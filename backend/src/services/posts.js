import { prisma } from '../config/database.js';
import { ApiError } from '../utils/api-error.js';
import { requestJson } from '../providers/chat.js';
import { contentSchema } from '../validators/content.js';
import { getBusiness } from './businesses.js';
import { validateClaims } from './claims.js';

export function generateContent(business, topic, preferences, previous) {
  return requestJson(
    'Write a social post for the topic, audience, tone and platform supplied. Use only verified facts for factual business claims. Never invent pricing, discounts, metrics, rankings, testimonials, guarantees, certifications or awards. If previous content is supplied, write a fresh alternative. Return {"caption":"1-2200 characters","hashtags":["#Example"],"cta":"1-300 characters"}. Use at most 30 hashtags without spaces.',
    { business, topic, targetAudience: preferences.targetAudience ?? business.targetAudience,
      preferredTone: preferences.preferredTone ?? business.preferredTone, targetPlatform: preferences.targetPlatform, previous },
    contentSchema);
}

export function snapshot({ caption, hashtags, cta }) {
  return { caption, hashtags, cta };
}

export async function generatePost({ businessId, topic, ...preferences }) {
  const business = await getBusiness(businessId);
  const content = await generateContent(business, topic, preferences);
  const validation = await validateClaims(business, content);
  return prisma.$transaction(tx => tx.post.create({ data: {
    businessId, topic, ...content, ...validation, approvalStatus: 'DRAFT',
    history: { create: { revision: 1, action: 'CREATED', snapshot: content } },
  } }));
}

export const listPosts = where => prisma.post.findMany({ where, orderBy: { createdAt: 'desc' } });

export async function getPost(id) {
  const post = await prisma.post.findUnique({ where: { id } });
  if (!post) throw new ApiError(404, 'Post not found.');
  return post;
}

function stale() {
  return new ApiError(409, 'Post revision or review state changed. Reload the post before retrying.');
}

export async function revisePost(id, { revision, ...changes }, action) {
  const post = await getPost(id);
  if (post.revision !== revision) throw stale();
  const business = await getBusiness(post.businessId);
  const previous = snapshot(post);
  let content = previous;
  if (action === 'REGENERATED') content = await generateContent(business, post.topic, changes, previous);
  if (action === 'EDITED') content = { ...previous, ...changes };
  const validation = await validateClaims(business, content);

  // Slow provider calls happen outside the transaction. Recheck the revision at write time.
  return prisma.$transaction(async tx => {
    const data = action ? { ...validation, ...content, approvalStatus: 'DRAFT', revision: { increment: 1 } } : validation;
    const update = await tx.post.updateMany({ where: { id, revision, approvalStatus: post.approvalStatus, validationStatus: post.validationStatus }, data });
    if (!update.count) throw stale();
    if (action) await tx.approvalHistory.create({ data: { postId: id, revision: revision + 1, action, snapshot: content } });
    return tx.post.findUniqueOrThrow({ where: { id } });
  });
}
