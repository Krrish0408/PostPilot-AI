import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import * as controller from '../controllers/content.js';
import { approveInput, rejectInput, editInput, regenerateInput, revisionInput, noQuery } from '../validators/content.js';

export const contentRouter = Router();
const limitAI = rateLimit({ windowMs: 60000, limit: 20, keyGenerator: () => 'demo', standardHeaders: 'draft-7', legacyHeaders: false,
  message: { error: 'AI request limit reached. Try again in a minute.' } });

function rejectQuery(req, res, next) {
  noQuery.parse(req.query);
  next();
}

contentRouter.post('/businesses', rejectQuery, controller.createBusiness);
contentRouter.get('/businesses', rejectQuery, controller.listBusinesses);
contentRouter.get('/businesses/:id', rejectQuery, controller.getBusiness);
contentRouter.post('/posts/generate', limitAI, rejectQuery, controller.generatePost);
contentRouter.get('/posts', controller.listPosts);
contentRouter.get('/posts/:id', rejectQuery, controller.getPost);
contentRouter.patch('/posts/:id', limitAI, rejectQuery, controller.revisionHandler(editInput, 'EDITED'));
contentRouter.post('/posts/:id/regenerate', limitAI, rejectQuery, controller.revisionHandler(regenerateInput, 'REGENERATED'));
contentRouter.post('/posts/:id/validate', limitAI, rejectQuery, controller.revisionHandler(revisionInput));
contentRouter.post('/posts/:id/approve', rejectQuery, controller.decisionHandler(approveInput, 'APPROVED'));
contentRouter.post('/posts/:id/reject', rejectQuery, controller.decisionHandler(rejectInput, 'REJECTED'));
contentRouter.get('/posts/:id/history', rejectQuery, controller.history);
