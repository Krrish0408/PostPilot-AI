import { randomUUID } from 'node:crypto';
import { prisma } from '../config/database.js';
import { publishing } from '../config/publishing.js';
import { requirePublishingEligibility } from './approvals.js';
import { snapshot } from './posts.js';
import { ApiError } from '../utils/api-error.js';
import { dispatch } from '../queues/publishing.js';

export const asMock = job => ({ ...job, providerType: 'MOCK' });

export async function submit(id, { revision, platforms, scheduledAt }) {
  const when = scheduledAt ? new Date(scheduledAt) : null;
  const persist = () => prisma.$transaction(async tx => {
    const post = await tx.post.findUnique({ where: { id } });
    if (!post) throw new ApiError(404, 'Post not found.');
    const approvedSnapshot = await requirePublishingEligibility(tx, id, revision, snapshot(post));
    if (when && when <= new Date()) throw new ApiError(400, 'Schedule must be in the future.');
    const rows = [];
    for (const platform of platforms) {
      const idempotencyKey = [post.id, revision, platform].join('-');
      const existing = await tx.publishingJob.findUnique({ where: { idempotencyKey } });
      if (existing) {
        if (existing.scheduledAt?.getTime() !== when?.getTime()) {
          throw new ApiError(409, 'This revision and platform already have a different delivery time.');
        }
        rows.push(existing);
      } else {
        const jobId = randomUUID();
        rows.push(await tx.publishingJob.create({ data: {
          id: jobId, queueJobId: jobId, postId: post.id, approvedRevision: revision, platform,
          approvedSnapshot, idempotencyKey, scheduledAt: when, maxAttempts: publishing.attempts,
          status: when ? 'SCHEDULED' : 'QUEUED',
        } }));
      }
    }
    return rows;
  });
  let jobs;
  try {
    jobs = await persist();
  } catch (error) {
    // Another writer may have won the unique key. Read its committed intent.
    if (error.code !== 'P2002') throw error;
    jobs = await persist();
  }
  // Redis failure is not a failed submission: the committed rows are the outbox.
  const results = await Promise.allSettled(jobs.map(job => dispatch(job)));
  return { jobs: jobs.map(asMock), dispatchPending: results.some(result => result.status === 'rejected') };
}

export async function listJobs({ limit, offset, ...where }) {
  const rows = await prisma.publishingJob.findMany({ where, take: limit, skip: offset,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    include: { post: { select: { id: true, businessId: true, topic: true, revision: true } } },
  });
  return rows.map(asMock);
}

export async function getJob(id) {
  const row = await prisma.publishingJob.findUnique({ where: { id }, include: { attempts: { orderBy: { attemptNumber: 'asc' } } } });
  if (!row) throw new ApiError(404, 'Publishing job not found.');
  return asMock(row);
}

export async function dashboard() {
  const [posts, jobs] = await prisma.$transaction([
    prisma.post.groupBy({ by: ['approvalStatus'], _count: true }),
    prisma.$queryRaw`SELECT status, count(*)::int AS jobs, count(DISTINCT "postId")::int AS posts
      FROM "PublishingJob" GROUP BY status`,
  ], { isolationLevel: 'RepeatableRead' });
  const postCount = status => posts.find(row => row.approvalStatus === status)?._count ?? 0;
  const count = (status, field = 'jobs') => jobs.find(row => row.status === status)?.[field] ?? 0;
  return { totalPosts: posts.reduce((sum, row) => sum + row._count, 0),
    draftPosts: postCount('DRAFT'), approvedPosts: postCount('APPROVED'), rejectedPosts: postCount('REJECTED'),
    queuedJobs: count('QUEUED'), scheduledJobs: count('SCHEDULED'), processingJobs: count('PROCESSING'),
    publishedJobs: count('PUBLISHED'), failedJobs: count('FAILED'),
    distinctPublishedPosts: count('PUBLISHED', 'posts'), distinctScheduledPosts: count('SCHEDULED', 'posts') };
}
