import { isDeepStrictEqual } from 'node:util';
import { prisma } from '../config/database.js';
import { ApiError } from '../utils/api-error.js';
import { snapshot } from './posts.js';

async function lockRevision(tx, id, revision) {
  // Hold the post row until the decision (or future job insertion) commits.
  const [post] = await tx.$queryRaw`SELECT * FROM "Post" WHERE id = ${id}::uuid FOR UPDATE`;
  if (!post) throw new ApiError(404, 'Post not found.');
  if (post.revision !== revision) throw new ApiError(409, 'Revision changed. Reload the post.');
  return post;
}

async function matchingDecision(tx, post, action) {
  const record = await tx.approvalHistory.findFirst({
    where: { postId: post.id, revision: post.revision, action },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });
  return record && isDeepStrictEqual(record.snapshot, snapshot(post));
}

export function decidePost(id, { revision, comments }, action) {
  return prisma.$transaction(async tx => {
    const post = await lockRevision(tx, id, revision);
    const approving = action === 'APPROVED';
    if (approving && post.validationStatus !== 'PASSED') {
      throw new ApiError(409, 'Approval requires passed claim validation.');
    }
    if (post.approvalStatus === action && await matchingDecision(tx, post, action)) return post;
    if (post.approvalStatus !== 'DRAFT') throw new ApiError(409, 'Only a draft can receive a new decision.');

    const update = await tx.post.updateMany({
      where: {
        id, revision, approvalStatus: 'DRAFT', ...(approving && { validationStatus: 'PASSED' }),
        jobs: { none: { approvedRevision: revision, status: { in: ['QUEUED', 'SCHEDULED', 'PROCESSING', 'PUBLISHED'] } } },
      },
      data: { approvalStatus: action },
    });
    if (!update.count) throw new ApiError(409, 'Revision is no longer available for review.');
    await tx.approvalHistory.create({ data: { postId: id, revision, action, comments, snapshot: snapshot(post) } });
    return { ...post, approvalStatus: action };
  });
}

export async function listHistory(id) {
  const post = await prisma.post.findUnique({
    where: { id }, select: { history: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] } },
  });
  if (!post) throw new ApiError(404, 'Post not found.');
  return post.history;
}

// Supply the same interactive transaction that will create the publishing job.
export async function requirePublishingEligibility(tx, id, revision, intendedContent) {
  const post = await lockRevision(tx, id, revision);
  if (post.approvalStatus !== 'APPROVED' || post.validationStatus !== 'PASSED') {
    throw new ApiError(409, 'Publishing requires approved, validated content.');
  }
  if (!isDeepStrictEqual(snapshot(post), intendedContent) || !await matchingDecision(tx, post, 'APPROVED')) {
    throw new ApiError(409, 'Content does not match an explicit approval for this revision.');
  }
  return snapshot(post);
}
