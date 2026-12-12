import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { demoClient } from './demo-client.js';
import { app } from '../src/app.js';
import { prisma } from '../src/config/database.js';
import { revisePost } from '../src/services/posts.js';

vi.mock('../src/config/database.js', () => ({ prisma: {
  business: { create: vi.fn(), findUnique: vi.fn(), findMany: vi.fn() },
  post: { create: vi.fn(), findUnique: vi.fn(), updateMany: vi.fn(), findUniqueOrThrow: vi.fn(), findMany: vi.fn() },
  approvalHistory: { create: vi.fn() }, $transaction: vi.fn(),
} }));

let client;
beforeAll(async () => { client = await demoClient(app); });

const businessId = '49f72147-2b78-4c9e-a933-5e6caf186455';
const id = '83ab962b-8856-4779-abca-047069629855';
const profile = { name: 'Paper Kite', description: 'Paper goods', industry: 'Design',
  preferredTone: 'Warm', targetAudience: 'Families', verifiedFacts: ['We have 20 designs.'] };
const content = { caption: 'We have 20 designs.', hashtags: ['#Kites'], cta: 'Explore designs' };
const post = { ...content, id, businessId, topic: 'Designs', revision: 3, validationStatus: 'PASSED', approvalStatus: 'APPROVED' };
const generate = () => client.post('/api/posts/generate').send({ businessId, topic: 'Designs' });
function reply(json) {
  fetch.mockResolvedValueOnce(Response.json({ choices: [{ message: { content: JSON.stringify(json) } }] }));
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('AI_API_KEY', 'test-only');
  vi.stubEnv('AI_MODEL', 'test-model');
  vi.stubEnv('AI_BASE_URL', 'https://invalid.example/v1');
  vi.stubGlobal('fetch', vi.fn());
  prisma.business.findUnique.mockResolvedValue({ id: businessId, ...profile });
  prisma.post.findUnique.mockResolvedValue(post);
  prisma.$transaction.mockImplementation(fn => fn(prisma));
  prisma.post.create.mockImplementation(({ data }) => ({ id, ...data }));
  prisma.post.updateMany.mockResolvedValue({ count: 1 });
  prisma.post.findUniqueOrThrow.mockResolvedValue({ id, revision: 4 });
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it('creates, lists and retrieves a business; rejects missing fields', async () => {
  const saved = { id: businessId, ...profile };
  prisma.business.create.mockResolvedValue(saved);
  prisma.business.findMany.mockResolvedValue([saved]);
  await client.post('/api/businesses').send(profile).expect(201, saved);
  expect(prisma.business.create).toHaveBeenCalledWith({ data: profile });
  await client.get('/api/businesses').expect(200, [saved]);
  await client.get('/api/businesses/' + businessId).expect(200, saved);
  await client.post('/api/businesses').send({ name: 'Only' }).expect(400);
});

it('persists validated generated content and its original snapshot together', async () => {
  reply(content); reply({ findings: [] });
  const res = await generate().expect(201);
  expect(res.body).toMatchObject({ validationStatus: 'PASSED', approvalStatus: 'DRAFT', ...content });
  expect(prisma.post.create.mock.calls[0][0].data.history.create).toEqual({ revision: 1, action: 'CREATED', snapshot: content });
  expect(prisma.$transaction).toHaveBeenCalledOnce();
});

it('flags mismatched numerical context and semantic findings in CTA', async () => {
  reply({ ...content, caption: 'We have 20 awards.', cta: 'Try our patented designs' });
  reply({ findings: [{ claim: 'patented', reason: 'No patent evidence', severity: 'HIGH', suggestedCorrection: 'Remove patented' }] });
  const res = await generate().expect(201);
  expect(res.body.validationStatus).toBe('FAILED');
  expect(res.body.validationFindings.map(f => f.claim)).toEqual(['We have 20 awards.', 'patented']);
});

const coffeeFacts = 'Cold coffee costs ₹99. Open daily from 10 AM to 9 PM.';
it.each([
  ['both stored facts', 'Cold coffee costs ₹99.\nOpen daily from 10 AM to 9 PM.', []],
  ['changed price', 'Cold coffee costs ₹89. Open daily from 10 AM to 9 PM.', ['Cold coffee costs ₹89.']],
  ['changed hours', 'Cold coffee costs ₹99. Open daily from 10 AM to 10 PM.', ['Open daily from 10 AM to 10 PM.']],
  ['same price, different product', 'Hot coffee costs ₹99.', ['Hot coffee costs ₹99.']],
  ['added qualifier', 'Cold coffee costs ₹99 per litre.', ['Cold coffee costs ₹99 per litre.']],
])('revalidates %s against the saved multi-sentence fact entry', async (_label, caption, unsupported) => {
  prisma.business.findUnique.mockResolvedValue({ id: businessId, ...profile, verifiedFacts: [coffeeFacts] });
  prisma.post.findUnique.mockResolvedValue({ ...post, caption });
  reply({ findings: [] });

  await revisePost(id, { revision: post.revision });
  expect(prisma.business.findUnique).toHaveBeenCalledWith({ where: { id: businessId } });
  expect(fetch).toHaveBeenCalledOnce(); // Semantic review still runs even for exact rule matches.
  const { data } = prisma.post.updateMany.mock.calls[0][0];
  expect(data.validationStatus).toBe(unsupported.length ? 'FAILED' : 'PASSED');
  expect(data.validationFindings.map(f => [f.claim, f.severity])).toEqual(unsupported.map(claim => [claim, 'HIGH']));
});

it.each([[401,503], [429,429], [500,502]])('maps upstream %s to HTTP %s', async (upstream, expected) => {
  fetch.mockResolvedValue(Response.json({}, { status: upstream }));
  await generate().expect(expected);
  expect(prisma.$transaction).not.toHaveBeenCalled();
});

it('rejects invalid generation JSON shape and missing configuration', async () => {
  reply({ caption: 'Incomplete' });
  await generate().expect(502);
  vi.stubEnv('AI_API_KEY', '');
  await generate().expect(503);
  expect(prisma.post.create).not.toHaveBeenCalled();
});

it.each(['timeout','invalid'])('keeps validation pending on %s review', async mode => {
  reply(content);
  if (mode === 'timeout') fetch.mockRejectedValueOnce(new DOMException('timeout', 'TimeoutError'));
  else reply({ findings: 'wrong' });
  const res = await generate().expect(201);
  expect(res.body.validationStatus).toBe('PENDING');
});

it.each(['EDITED','REGENERATED'])('invalidates approval and records %s revision', async action => {
  const changed = { ...content, caption: 'Discover our designs' };
  let call;
  if (action === 'EDITED') call = client.patch('/api/posts/' + id).send({ revision: 3, caption: changed.caption });
  else {
    reply(changed);
    call = client.post('/api/posts/' + id + '/regenerate').send({ revision: 3 });
  }
  reply({ findings: [] });
  await call.expect(200);
  expect(prisma.post.updateMany).toHaveBeenCalledWith({ where: { id, revision: 3, approvalStatus: 'APPROVED', validationStatus: 'PASSED' },
    data: { ...changed, validationStatus: 'PASSED', validationFindings: [], revision: { increment: 1 }, approvalStatus: 'DRAFT' } });
  expect(prisma.approvalHistory.create).toHaveBeenCalledWith({ data: { postId: id, revision: 4, action, snapshot: changed } });
});

it('rejects stale clients and a lost concurrent write without adding history', async () => {
  const update = revision => client.patch('/api/posts/' + id).send({ caption: 'Changed', revision });
  await update(2).expect(409);
  expect(fetch).not.toHaveBeenCalled();
  reply({ findings: [] });
  prisma.post.updateMany.mockResolvedValue({ count: 0 });
  await update(3).expect(409);
  expect(prisma.approvalHistory.create).not.toHaveBeenCalled();
});

it('validates filters and ids, lists posts and distinguishes missing records', async () => {
  prisma.post.findMany.mockResolvedValue([post]);
  await client.get('/api/posts?approvalStatus=DRAFT&businessId=' + businessId).expect(200);
  expect(prisma.post.findMany.mock.calls[0][0].where).toEqual({ approvalStatus: 'DRAFT', businessId });
  await client.get('/api/posts?approvalStatus=INVALID').expect(400);
  await client.get('/api/posts/invalid').expect(400);
  await client.get('/api/posts/' + id).expect(200, post);
  prisma.post.findUnique.mockResolvedValue(null);
  await client.get('/api/posts/' + id).expect(404);
  prisma.business.findUnique.mockResolvedValue(null);
  await generate().expect(404);
});

it('revalidates without changing revision or history', async () => {
  reply({ findings: [] });
  await client.post('/api/posts/' + id + '/validate').send({ revision: 3 }).expect(200);
  expect(prisma.post.updateMany.mock.calls[0][0].data).toEqual({ validationStatus: 'PASSED', validationFindings: [] });
  expect(prisma.approvalHistory.create).not.toHaveBeenCalled();
});

it('does not overwrite a rejection made during semantic revalidation', async () => {
  const reviewed = { ...post, approvalStatus: 'DRAFT' };
  prisma.post.findUnique.mockResolvedValue({ ...reviewed });
  fetch.mockImplementationOnce(async () => {
    reviewed.approvalStatus = 'REJECTED';
    return Response.json({ choices: [{ message: { content: '{"findings":[]}' } }] });
  });
  prisma.post.updateMany.mockImplementation(async ({ where }) => ({
    count: reviewed.approvalStatus === where.approvalStatus ? 1 : 0,
  }));
  await client.post('/api/posts/' + id + '/validate').send({ revision: 3 }).expect(409);
  expect(prisma.approvalHistory.create).not.toHaveBeenCalled();
});
