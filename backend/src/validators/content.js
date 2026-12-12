import { z } from 'zod';

const text = max => z.string().trim().min(1).max(max);
export const idParams = z.strictObject({ id: z.uuid() });
export const noQuery = z.strictObject({});
export const businessInput = z.strictObject({
  name: text(160), description: text(2000), industry: text(160),
  targetAudience: text(500), preferredTone: text(200),
  verifiedFacts: z.array(text(500)).max(50),
});

const preferences = {
  targetAudience: text(500).optional(), preferredTone: text(200).optional(),
  targetPlatform: z.enum(['FACEBOOK', 'INSTAGRAM']).optional(),
};
export const generateInput = z.strictObject({ businessId: z.uuid(), topic: text(500), ...preferences });
const revision = z.number().int().positive();
export const revisionInput = z.strictObject({ revision });
export const regenerateInput = revisionInput.extend(preferences);
export const contentSchema = z.strictObject({
  caption: text(2200),
  hashtags: z.array(text(80).regex(/^#[\p{L}\p{M}\p{N}_]+$/u)).max(30),
  cta: text(300),
});
export const editInput = contentSchema.partial().extend({ revision })
  .refine(data => Object.keys(data).length > 1, 'Include at least one content field');
export const postFilters = z.strictObject({
  businessId: z.uuid().optional(), approvalStatus: z.enum(['DRAFT', 'APPROVED', 'REJECTED']).optional(),
});
export const reviewSchema = z.strictObject({
  findings: z.array(z.strictObject({
    claim: text(2500), reason: text(1000), severity: z.enum(['LOW', 'MEDIUM', 'HIGH']),
    suggestedCorrection: text(1000),
  })).max(100),
});

export const approveInput = revisionInput.extend({ comments: z.string().max(1000).optional() });
export const rejectInput = revisionInput.extend({ comments: z.string().max(1000).trim().min(1) });
