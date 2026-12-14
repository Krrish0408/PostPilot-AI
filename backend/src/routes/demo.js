import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import * as input from '../validators/content.js';
import { generateContent, snapshot } from '../services/posts.js';
import { validateClaims } from '../services/claims.js';
import { filters, publish, schedule } from './publishing.js';
import { notFound } from '../middleware/errors.js';
import { ApiError } from '../utils/api-error.js';

const row = data => ({ ...data, id: randomUUID(), createdAt: new Date() });
export function createWorkspace() {
  return { businesses: [row({ name: 'Fern Street Studio', industry: 'Ceramics',
    description: 'A neighborhood pottery studio.', targetAudience: 'Local makers',
    preferredTone: 'Friendly', verifiedFacts: ['We offer pottery workshops.'] })],
    posts: [], history: [], jobs: [], credits: 6, writes: 50 };
}
const router = Router();
export const demoRouter = router;
function find(rows, id) {
  const result = rows.find(item => item.id === id);
  if (!result) throw new ApiError(404, 'Not found in this demo.');
  return result;
}
router.use((req, res, next) => {
  if (!['GET', 'HEAD'].includes(req.method) && res.locals.demo.writes-- <= 0)
    throw new ApiError(429, 'Demo write limit reached.');
  next();
});
const aiRate = rateLimit({ windowMs: 60_000, limit: 12, keyGenerator: () => 'public-demo',
  message: { error: 'Demo AI is busy. Try again in a minute.' } });
function charge(workspace) {
  if (workspace.credits <= 0) throw new ApiError(429, 'Demo AI quota reached.');
  workspace.credits--;
}
router.get('/businesses', (_, res) => res.json(res.locals.demo.businesses));
router.post('/businesses', (req, res) => {
  const business = row(input.businessInput.parse(req.body));
  res.locals.demo.businesses.unshift(business);
  res.status(201).json(business);
});
router.get('/businesses/:id', (req, res) => res.json(find(res.locals.demo.businesses, req.params.id)));
const matches = (item, query) => Object.entries(query).every(([key, value]) => item[key] === value);
router.get('/posts', (req, res) => {
  const query = input.postFilters.parse(req.query);
  res.json(res.locals.demo.posts.filter(p => matches(p, query)));
});
function record(workspace, post, action, comments) {
  workspace.history.push(row({ postId: post.id, revision: post.revision, action, comments, snapshot: snapshot(post) }));
}
router.post('/posts/generate', aiRate, async (req, res) => {
  const workspace = res.locals.demo;
  const { businessId, topic, ...prefs } = input.generateInput.parse(req.body);
  const business = find(workspace.businesses, businessId);
  charge(workspace);
  const content = await generateContent(business, topic, prefs);
  const validation = await validateClaims(business, content);
  const post = row({ businessId, topic, ...content, ...validation, revision: 1, approvalStatus: 'DRAFT' });
  workspace.posts.unshift(post);
  record(workspace, post, 'CREATED');
  res.status(201).json(post);
});
router.param('postId', (req, res, next, id) => {
  res.locals.post = find(res.locals.demo.posts, id);
  next();
});
router.get('/posts/:postId', (_, res) => res.json(res.locals.post));
router.get('/posts/:postId/history', (_, res) => res.json(res.locals.demo.history.filter(h => h.postId === res.locals.post.id)));
function current(post, revision) {
  if (post.revision !== revision) throw new ApiError(409, 'Reload the current revision.');
}
for (const [method, suffix, schema, action] of [
  ['patch', '', input.editInput, 'EDITED'], ['post', '/regenerate', input.regenerateInput, 'REGENERATED'],
  ['post', '/validate', input.revisionInput, null],
]) router[method]('/posts/:postId' + suffix, aiRate, async (req, res) => {
  const { demo, post } = res.locals;
  const { revision, ...changes } = schema.parse(req.body);
  current(post, revision);
  const status = post.approvalStatus;
  charge(demo);
  const business = find(demo.businesses, post.businessId);
  const content = action === 'REGENERATED' ? await generateContent(business, post.topic, changes, snapshot(post))
    : { ...snapshot(post), ...changes };
  const validation = await validateClaims(business, content);
  current(post, revision);
  if (post.approvalStatus !== status) throw new ApiError(409, 'Review state changed.');
  Object.assign(post, content, validation);
  if (action) {
    post.revision++;
    post.approvalStatus = 'DRAFT';
    record(demo, post, action);
  }
  res.json(post);
});
for (const [path, schema, status] of [['approve', input.approveInput, 'APPROVED'], ['reject', input.rejectInput, 'REJECTED']])
  router.post('/posts/:postId/' + path, (req, res) => {
    const { post, demo } = res.locals;
    const { revision, comments } = schema.parse(req.body);
    current(post, revision);
    if (post.approvalStatus !== 'DRAFT' || (status === 'APPROVED' && post.validationStatus !== 'PASSED'))
      throw new ApiError(409, 'This draft is not eligible for that decision.');
    post.approvalStatus = status;
    record(demo, post, status, comments);
    res.json(post);
  });
for (const [path, schema] of [['publish', publish], ['schedule', schedule]])
  router.post('/posts/:postId/' + path, (req, res) => {
    const { demo, post } = res.locals;
    const { revision, platforms, scheduledAt } = schema.parse(req.body);
    current(post, revision);
    if (post.approvalStatus !== 'APPROVED' || post.validationStatus !== 'PASSED')
      throw new ApiError(409, 'Approve a validated draft first.');
    const jobs = platforms.map(platform => {
      const existing = demo.jobs.find(j => j.postId === post.id && j.platform === platform && j.approvedRevision === revision);
      if (existing && existing.scheduledAt !== scheduledAt) throw new ApiError(409, 'Already scheduled.');
      return existing || row({ postId: post.id, post: { topic: post.topic, id: post.id }, approvedRevision: revision,
        approvedSnapshot: snapshot(post), platform, scheduledAt, providerType: 'MOCK', attemptCount: 0, maxAttempts: 0, attempts: [],
        status: scheduledAt ? 'SCHEDULED' : 'PUBLISHED' });
    });
    demo.jobs.unshift(...jobs.filter(j => !demo.jobs.includes(j)));
    res.status(202).json({ jobs, dispatchPending: false });
  });
router.get('/jobs', (req, res) => {
  const { limit, offset, ...query } = filters.parse(req.query);
  res.json(res.locals.demo.jobs.filter(j => matches(j, query)).slice(offset, offset + limit));
});
router.get('/jobs/:id', (req, res) => res.json(find(res.locals.demo.jobs, req.params.id)));
router.get('/dashboard/stats', (_, res) => {
  const { posts, jobs } = res.locals.demo;
  const stats = { totalPosts: posts.length };
  for (const status of ['DRAFT', 'APPROVED', 'REJECTED'])
    stats[status.toLowerCase() + 'Posts'] = posts.filter(p => p.approvalStatus === status).length;
  for (const status of ['QUEUED', 'PROCESSING', 'PUBLISHED', 'SCHEDULED', 'FAILED'])
    stats[status.toLowerCase() + 'Jobs'] = jobs.filter(j => j.status === status).length;
  for (const status of ['Published', 'Scheduled'])
    stats['distinct' + status + 'Posts'] = new Set(jobs.filter(j => j.status === status.toUpperCase()).map(j => j.postId)).size;
  res.json(stats);
});
// Fail closed: a new production route is not automatically available to visitors.
router.use(notFound);
