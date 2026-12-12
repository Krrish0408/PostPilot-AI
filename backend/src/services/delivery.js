import { prisma } from '../config/database.js';
import { publishing } from '../config/publishing.js';
import { requirePublishingEligibility } from './approvals.js';
import { mockProviders } from '../providers/mock-publishing.js';
import { ApiError } from '../utils/api-error.js';

async function lockJob(tx, id) {
  const [row] = await tx.$queryRaw`SELECT * FROM "PublishingJob" WHERE id = ${id}::uuid FOR UPDATE`;
  return row;
}

async function claim(tx, id) {
  const job = await lockJob(tx, id);
  if (!job || ['PUBLISHED', 'FAILED'].includes(job.status)) return {};
  if (job.scheduledAt > new Date()) return { waitUntil: job.scheduledAt.getTime() };
  // Reuse the open attempt if a previous worker died before committing its result.
  if (job.status === 'PROCESSING') return { number: job.attemptCount };
  if (job.attemptCount > 0) {
    const last = await tx.publishingAttempt.findUniqueOrThrow({ where: {
      publishingJobId_attemptNumber: { publishingJobId: id, attemptNumber: job.attemptCount },
    } });
    const due = last.completedAt.getTime() + publishing.backoff * 2 ** (job.attemptCount - 1);
    if (due > Date.now()) return { waitUntil: due };
  }
  const number = job.attemptCount + 1;
  await tx.publishingJob.update({ where: { id }, data: { status: 'PROCESSING', attemptCount: number } });
  await tx.publishingAttempt.create({ data: { publishingJobId: id, attemptNumber: number } });
  return { number };
}

async function finish(tx, id, number, providers) {
  const job = await lockJob(tx, id);
  if (job.status !== 'PROCESSING' || job.attemptCount !== number) return {};
  let errorMessage;
  let permanent = false;
  let receipt;
  try {
    await requirePublishingEligibility(tx, job.postId, job.approvedRevision, job.approvedSnapshot);
  } catch (error) {
    if (!(error instanceof ApiError)) throw error; // DB interruption: resume this attempt.
    permanent = true;
    errorMessage = 'Revision is no longer eligible for publishing.';
  }
  if (!permanent) {
    try {
      receipt = await providers[job.platform](job);
    } catch {
      errorMessage = 'MOCK provider temporarily unavailable.';
    }
  }
  const retry = Boolean(errorMessage) && !permanent && number < job.maxAttempts;
  const status = errorMessage ? (retry ? 'QUEUED' : 'FAILED') : 'PUBLISHED';
  await tx.publishingAttempt.update({ where: {
    publishingJobId_attemptNumber: { publishingJobId: id, attemptNumber: number },
  }, data: { status: errorMessage ? 'FAILED' : 'SUCCEEDED', completedAt: new Date(), errorMessage } });
  await tx.publishingJob.update({ where: { id }, data: { status, ...receipt, lastError: errorMessage ?? null } });
  return { retry, failed: status === 'FAILED' };
}

export async function processDelivery(id, providers = mockProviders) {
  const ticket = await prisma.$transaction(tx => claim(tx, id));
  if (!ticket.number) return ticket;
  return prisma.$transaction(tx => finish(tx, id, ticket.number, providers));
}
