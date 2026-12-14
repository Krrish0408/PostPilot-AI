import { Router } from 'express';
import { z } from 'zod';
import { revisionInput, idParams, noQuery } from '../validators/content.js';
import { submit, listJobs, getJob, dashboard } from '../services/publishing.js';

const platform = z.enum(['FACEBOOK', 'INSTAGRAM']);
export const publish = revisionInput.extend({ platforms: z.array(platform).min(1).max(2)
  .refine(items => new Set(items).size === items.length, 'Platforms must be unique') });
export const schedule = publish.extend({ scheduledAt: z.iso.datetime({ offset: true })
  .refine(value => Date.parse(value) > Date.now(), 'Schedule must be in the future') });
export const filters = z.strictObject({
  platform: platform.optional(), postId: z.uuid().optional(),
  status: z.enum(['QUEUED', 'SCHEDULED', 'PROCESSING', 'PUBLISHED', 'FAILED']).optional(),
  offset: z.coerce.number().int().min(0).max(2147483647).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const publishingRouter = Router();
function submission(schema) {
  return async (req, res) => {
    noQuery.parse(req.query);
    const { id } = idParams.parse(req.params);
    res.status(202).json(await submit(id, schema.parse(req.body)));
  };
}
publishingRouter.post('/posts/:id/publish', submission(publish));
publishingRouter.post('/posts/:id/schedule', submission(schedule));
publishingRouter.get('/jobs', async (req, res) => res.json(await listJobs(filters.parse(req.query))));
publishingRouter.get('/jobs/:id', async (req, res) => {
  noQuery.parse(req.query);
  res.json(await getJob(idParams.parse(req.params).id));
});
publishingRouter.get('/dashboard/stats', async (req, res) => {
  noQuery.parse(req.query);
  res.json(await dashboard());
});
