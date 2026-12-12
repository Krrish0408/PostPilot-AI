import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { demoClient } from '../test/demo-client.js';
import { randomUUID } from 'node:crypto';

// Never inherit the application's database or queue. No deletes or resets.
const pgUrl = process.env.TEST_DATABASE_URL;
const redisUrl = process.env.TEST_REDIS_URL;
if (!pgUrl || !redisUrl || !new URL(pgUrl).pathname.endsWith('_test')) {
  throw new Error('Supply TEST_DATABASE_URL (database name ending _test) and a dedicated TEST_REDIS_URL.');
}
Object.assign(process.env, { DATABASE_URL: pgUrl, DIRECT_URL: pgUrl, REDIS_URL: redisUrl,
  PUBLISH_MAX_ATTEMPTS: '3', PUBLISH_BACKOFF_MS: '100', PUBLISH_PROVIDER: 'mock' });

const { prisma } = await import('../src/config/database.js');
const { app } = await import('../src/app.js');
const { reconcile, closeProducer } = await import('../src/queues/publishing.js');
const { startConsumer } = await import('../src/workers/consumer.js');
const { mockProviders } = await import('../src/providers/mock-publishing.js');
const { processDelivery } = await import('../src/services/delivery.js');
const { submit } = await import('../src/services/publishing.js');
let business, consumer, client;
const behavior = new Map();
const content = { caption: 'Paper kites', hashtags: ['#Design'], cta: 'Explore' };

beforeAll(async () => {
  client = await demoClient(app);
  business = await prisma.business.create({ data: { name: 'Integration ' + randomUUID(), description: 'Fixture',
    industry: 'Design', targetAudience: 'Families', preferredTone: 'Warm', verifiedFacts: [] } });
  consumer = startConsumer({ ...mockProviders, FACEBOOK(job) {
    if ((behavior.get(job.postId) ?? 0) >= job.attemptCount) throw new Error('Test transient');
    return mockProviders.FACEBOOK(job);
  } });
  await consumer.worker.waitUntilReady();
});
afterAll(async () => {
  await consumer?.close();
  await closeProducer();
  await prisma.$disconnect();
});
async function approved() {
  const post = await prisma.post.create({ data: { businessId: business.id, topic: 'Welcome', ...content, validationStatus: 'PASSED' } });
  await client.post('/api/posts/' + post.id + '/approve').send({ revision: 1 }).expect(200);
  return post;
}
async function terminal(id, status) {
  let row;
  await vi.waitFor(async () => {
    row = await prisma.publishingJob.findUniqueOrThrow({ where: { id }, include: { attempts: { orderBy: { attemptNumber: 'asc' } } } });
    expect(row.status).toBe(status);
  }, { timeout: 15000, interval: 70 });
  return row;
}

it('serializes concurrent submissions, retries automatically and commits one MOCK receipt per platform', async () => {
  const post = await approved();
  behavior.set(post.id, 1);
  const input = { platforms: ['FACEBOOK', 'INSTAGRAM'], revision: 1 };
  const [a,b] = await Promise.all([submit(post.id, input), submit(post.id, input)]);
  expect(a.jobs.map(j => j.id)).toEqual(b.jobs.map(j => j.id));
  await reconcile();
  const fb = await terminal(a.jobs[0].id, 'PUBLISHED');
  const ig = await terminal(a.jobs[1].id, 'PUBLISHED');
  expect(fb.attempts.map(a => a.status)).toEqual(['FAILED', 'SUCCEEDED']);
  expect(ig.attemptCount).toBe(1);
  await processDelivery(fb.id);
  expect((await terminal(fb.id, 'PUBLISHED')).providerReference).toBe(fb.providerReference);
  const detail = await client.get('/api/jobs/' + fb.id).expect(200);
  expect(detail.body.attempts.map(a => a.attemptNumber)).toEqual([1,2]);
  const list = await client.get('/api/jobs').query({ postId: post.id, platform: 'FACEBOOK', status: 'PUBLISHED' }).expect(200);
  expect(list.body.map(j => j.id)).toEqual([fb.id]);
  const stats = await client.get('/api/dashboard/stats').expect(200);
  expect(stats.body.publishedJobs).toBeGreaterThan(stats.body.distinctPublishedPosts);
});

it('honors a scheduled instant and rejects stale content before delivery', async () => {
  const post = await approved();
  const when = new Date(Date.now() + 2000);
  const { jobs } = await submit(post.id, { revision: 1, platforms: ['FACEBOOK','INSTAGRAM'], scheduledAt: when.toISOString() });
  expect((await processDelivery(jobs[0].id)).waitUntil).toBe(when.getTime());
  await prisma.post.update({ where: { id: post.id }, data: { revision: 2, approvalStatus: 'DRAFT' } });
  await reconcile();
  const failed = await terminal(jobs[0].id, 'FAILED');
  expect(failed.attemptCount).toBe(1);
  expect(failed.providerReference).toBeNull();
  expect(failed.attempts[0].startedAt.getTime()).toBeGreaterThanOrEqual(when.getTime());
  await terminal(jobs[1].id, 'FAILED');
});

it('stops at the durable attempt limit', async () => {
  const post = await approved();
  behavior.set(post.id, 99);
  const { jobs } = await submit(post.id, { revision: 1, platforms: ['FACEBOOK'] });
  await reconcile();
  const failed = await terminal(jobs[0].id, 'FAILED');
  expect(failed.attempts.map(a => a.attemptNumber)).toEqual([1,2,3]);
  expect(failed.lastError).not.toContain('Test transient');
});

it('concurrent recovery resumes a committed PROCESSING attempt without a Redis job', async () => {
  const post = await approved();
  const job = await prisma.publishingJob.create({ data: { postId: post.id, platform: 'INSTAGRAM',
    approvedSnapshot: content, approvedRevision: 1, idempotencyKey: post.id + '-1-INSTAGRAM',
    status: 'PROCESSING', attemptCount: 1, attempts: { create: { attemptNumber: 1 } } } });
  await Promise.all([reconcile(), reconcile()]);
  const result = await terminal(job.id, 'PUBLISHED');
  expect(result.attempts).toHaveLength(1);
  expect(result.attempts[0].status).toBe('SUCCEEDED');
});

it('publishes a still-approved scheduled job no earlier than its requested instant', async () => {
  const post = await approved();
  const due = new Date(Date.now() + 1000);
  const response = await client.post('/api/posts/' + post.id + '/schedule').send({
    revision: 1, platforms: ['INSTAGRAM'], scheduledAt: due.toISOString(),
  }).expect(202);
  const result = await terminal(response.body.jobs[0].id, 'PUBLISHED');
  expect(result.publishedAt.getTime()).toBeGreaterThanOrEqual(due.getTime());
  expect(result.approvedSnapshot).toEqual(content);
});

it('requires explicit approval of the validated revision before an authenticated publish delivers its snapshot', async () => {
  // Start at the validated-content boundary; this fixture is not a live AI result.
  const draft = await prisma.post.create({ data: { businessId: business.id, topic: 'Workflow', ...content, validationStatus: 'PASSED' } });
  const path = '/api/posts/' + draft.id;
  const submission = { revision: draft.revision, platforms: ['FACEBOOK'] };
  await client.post(path + '/publish').send(submission).expect(409);
  await client.post(path + '/approve').send({ revision: draft.revision }).expect(200);
  const history = await client.get(path + '/history').expect(200);
  const decision = history.body.find(row => row.action === 'APPROVED');
  const result = await client.post(path + '/publish').send(submission).expect(202);
  const delivered = await terminal(result.body.jobs[0].id, 'PUBLISHED');
  expect(delivered.approvedRevision).toBe(decision.revision);
  expect(delivered.approvedSnapshot).toEqual(decision.snapshot);
  expect(delivered.providerReference).toMatch(/^MOCK-/);
});
