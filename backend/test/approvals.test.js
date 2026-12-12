import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { demoClient } from './demo-client.js';
import { app } from '../src/app.js';
import { prisma } from '../src/config/database.js';
import { requirePublishingEligibility } from '../src/services/approvals.js';

vi.mock('../src/config/database.js', () => ({ prisma: {
  $transaction: vi.fn(), post: { findUnique: vi.fn() },
} }));

let client;
beforeAll(async () => { client = await demoClient(app); });

const id = '83ab962b-8856-4779-abca-047069629855';
const content = { caption: 'Explore paper kites', hashtags: ['#Kites'], cta: null };
let post, records, tx;
const decide = (verb, body = { revision: 1 }) => client.post('/api/posts/' + id + '/' + verb).send(body);
const eligible = (intended = content) => requirePublishingEligibility(tx, id, 1, intended);

beforeEach(() => {
  vi.resetAllMocks();
  post = { ...content, id, revision: 1, approvalStatus: 'DRAFT', validationStatus: 'PASSED' };
  records = [];
  tx = {
    $queryRaw: vi.fn(async () => post ? [{ ...post }] : []),
    post: { updateMany: vi.fn(async ({ data }) => {
      Object.assign(post, data);
      return { count: 1 };
    }) },
    approvalHistory: {
      create: vi.fn(async ({ data }) => records.push(structuredClone(data))),
      findFirst: vi.fn(async ({ where }) => records.find(record =>
        record.postId === where.postId && record.revision === where.revision && record.action === where.action)),
    },
  };
  prisma.$transaction.mockImplementation(fn => fn(tx));
});

it.each([['approve', 'APPROVED'], ['reject', 'REJECTED']])('records %s exactly once inside the transaction', async (verb, action) => {
  if (verb === 'reject') post.validationStatus = 'FAILED';
  const body = { revision: 1, comments: 'Review note' };
  const result = await decide(verb, body).expect(200);
  expect(result.body.approvalStatus).toBe(action);
  await decide(verb, { ...body, comments: 'Retry' }).expect(200);
  expect(records).toEqual([{ postId: id, revision: 1, action, comments: body.comments, snapshot: content }]);
  expect(tx.post.updateMany).toHaveBeenCalledTimes(1);
  expect(tx.post.updateMany.mock.calls[0][0].where.jobs.none).toEqual({
    approvedRevision: 1, status: { in: ['QUEUED', 'SCHEDULED', 'PROCESSING', 'PUBLISHED'] },
  });
  expect(tx.$queryRaw.mock.calls[0][0].join('?')).toContain('FOR UPDATE');
  await decide(verb === 'approve' ? 'reject' : 'approve', body).expect(409);
});

it.each(['FAILED','PENDING'])('blocks approval when validation is %s', async status => {
  post.validationStatus = status;
  await decide('approve').expect(409);
  expect(tx.post.updateMany).not.toHaveBeenCalled();
});

it.each([{}, { comments: '  ' }, { comments: 'x'.repeat(1001) }])('requires a bounded reason for rejection', async fields => {
  await decide('reject', { revision: 1, ...fields }).expect(400);
  expect(prisma.$transaction).not.toHaveBeenCalled();
});

it('distinguishes invalid ID, missing post and stale revision', async () => {
  await client.post('/api/posts/invalid/approve').send({ revision: 1 }).expect(400);
  await decide('approve', { revision: 2 }).expect(409);
  post = null;
  await decide('approve').expect(404);
  expect(records).toEqual([]);
});

it('does not append history after a conditional write conflict', async () => {
  tx.post.updateMany.mockResolvedValue({ count: 0 });
  await decide('approve').expect(409);
  expect(records).toEqual([]);
});

it('aborts the transaction callback when the audit write fails', async () => {
  tx.approvalHistory.create.mockRejectedValue(new Error('private details'));
  await decide('approve').expect(500, { error: 'Internal server error' });
  await expect(prisma.$transaction.mock.results[0].value).rejects.toThrow('private details');
});

it('retrieves history ordered by time then ID, or 404 if missing', async () => {
  prisma.post.findUnique.mockResolvedValueOnce({ history: [{ action: 'APPROVED', snapshot: content }] }).mockResolvedValueOnce(null);
  const path = '/api/posts/' + id + '/history';
  await client.get(path).expect(200, [{ action: 'APPROVED', snapshot: content }]);
  expect(prisma.post.findUnique).toHaveBeenCalledWith({ where: { id }, select: {
    history: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
  } });
  await client.get(path).expect(404);
});

it('requires a matching explicit decision, revision, content and passed validation', async () => {
  await expect(eligible()).rejects.toMatchObject({ status: 409 });
  await decide('approve').expect(200);
  await expect(eligible()).resolves.toEqual(content);
  await expect(eligible({ ...content, hashtags: [] })).rejects.toMatchObject({ status: 409 });
  records[0].snapshot.caption = 'Different';
  await expect(eligible()).rejects.toMatchObject({ status: 409 });
  records[0].snapshot = content;
  records[0].revision = 2;
  await expect(eligible()).rejects.toMatchObject({ status: 409 });
  records[0].revision = 1;
  post.validationStatus = 'PENDING';
  await expect(eligible()).rejects.toMatchObject({ status: 409 });
  post.validationStatus = 'FAILED';
  await expect(eligible()).rejects.toMatchObject({ status: 409 });
  post.revision++;
  await expect(eligible()).rejects.toMatchObject({ status: 409 });
  post = null;
  await expect(eligible()).rejects.toMatchObject({ status: 404 });
});
