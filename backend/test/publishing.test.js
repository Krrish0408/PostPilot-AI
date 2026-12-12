import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { demoClient } from './demo-client.js';
import { app } from '../src/app.js';
import { prisma } from '../src/config/database.js';
import { dispatch } from '../src/queues/publishing.js';

vi.mock('../src/config/database.js', () => ({ prisma: { $transaction: vi.fn(),
  publishingJob: { findUnique: vi.fn(), findMany: vi.fn() } } }));
vi.mock('../src/queues/publishing.js', () => ({ dispatch: vi.fn() }));
let client;
beforeAll(async () => { client = await demoClient(app); });

const id = '83ab962b-8856-4779-abca-047069629855';
const content = { caption: 'Paper kites', hashtags: [], cta: null };
const input = { revision: 1, platforms: ['FACEBOOK','INSTAGRAM'] };
const later = new Date(Date.now() + 86400000).toISOString();
let tx, post, stored;
const send = (body = input, path = 'publish') => client.post('/api/posts/' + id + '/' + path).send(body);
beforeEach(() => {
  vi.resetAllMocks();
  post = { ...content, id, revision: 1, approvalStatus: 'APPROVED', validationStatus: 'PASSED' };
  stored = new Map();
  tx = { post: { findUnique: vi.fn(async () => post) }, $queryRaw: vi.fn(async () => [post]),
    approvalHistory: { findFirst: vi.fn(async () => ({ snapshot: content })) },
    publishingJob: { findUnique: vi.fn(async ({ where }) => stored.get(where.idempotencyKey)),
      create: vi.fn(async ({ data }) => { stored.set(data.idempotencyKey, data); return data; }) } };
  prisma.$transaction.mockImplementation(fn => fn(tx));
});

it('persists and deduplicates immediate jobs, preserving platform and exact snapshot', async () => {
  const response = await send().expect(202);
  expect(response.body.jobs.map(j => j.platform)).toEqual(input.platforms);
  expect(response.body.jobs[0]).toMatchObject({ approvedSnapshot: content, providerType: 'MOCK', approvedRevision: 1, status: 'QUEUED' });
  await send().expect(202, response.body);
  expect(tx.publishingJob.create).toHaveBeenCalledTimes(2);
});
it('accepts equivalent ISO times but conflicts on different delivery intent', async () => {
  const result = await send({ ...input, scheduledAt: later }, 'schedule').expect(202);
  expect(result.body.jobs[0]).toMatchObject({ status: 'SCHEDULED', scheduledAt: later });
  await send({ ...input, scheduledAt: later.replace('Z','+00:00') }, 'schedule').expect(202);
  await send().expect(409);
});
it.each([{ platforms: [] }, { platforms: ['META'] }, { platforms: ['FACEBOOK','FACEBOOK'] }, { revision: 0 }])(
  'rejects invalid publication input', async changes => { await send({ ...input, ...changes }).expect(400); });
it.each(['bad','2035-01-13T12:00:00','2001-01-01T12:00:00Z'])('rejects invalid or past schedule %s', async scheduledAt => {
  await send({ ...input, scheduledAt }, 'schedule').expect(400);
});
it.each([{ approvalStatus: 'DRAFT' }, { approvalStatus: 'REJECTED' }, { validationStatus: 'FAILED' },
  { validationStatus: 'PENDING' }, { revision: 2 }])('blocks ineligible or stale submissions', async changes => {
  Object.assign(post, changes);
  await send().expect(409);
  expect(dispatch).not.toHaveBeenCalled();
});
it('blocks a mismatched approval snapshot', async () => {
  tx.approvalHistory.findFirst.mockResolvedValue({ snapshot: { ...content, caption: 'Different' } });
  await send().expect(409);
});
it('acknowledges committed jobs during a Redis outage', async () => {
  dispatch.mockRejectedValue(new Error('private'));
  const response = await send().expect(202);
  expect(response.body.dispatchPending).toBe(true);
  expect(stored.size).toBe(2);
  expect(response.text).not.toContain('private');
});
it('distinguishes missing jobs and posts from invalid filters', async () => {
  post = null;
  await send().expect(404);
  await client.get('/api/jobs/' + id).expect(404);
  await client.get('/api/jobs?limit=500').expect(400);
  await client.get('/api/jobs?status=INVALID').expect(400);
});

it('rereads the committed intent after a database uniqueness race', async () => {
  await send().expect(202);
  prisma.$transaction.mockRejectedValueOnce(Object.assign(new Error('unique'), { code: 'P2002' }));
  await send().expect(202);
  expect(tx.publishingJob.create).toHaveBeenCalledTimes(2);
});
