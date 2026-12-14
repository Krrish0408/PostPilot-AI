import { expect, it, vi } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';

it('isolates passwordless sessions, denies unknown routes and enforces expiry and logout', async () => {
  const start = () => request(app).post('/api/auth/demo').expect(200);
  const first = (await start()).body;
  const second = (await start()).body;
  const client = token => request.agent(app).set('Authorization', 'Bearer ' + token);
  const a = client(first.token), b = client(second.token);
  const { body: [business] } = await a.get('/api/businesses').expect(200);
  await b.get('/api/businesses/' + business.id).expect(404);
  await b.post('/api/posts/generate').send({ businessId: business.id, topic: 'hello' }).expect(404);
  await a.get('/api/production-only').expect(404);
  await a.post('/api/auth/logout').expect(200);
  await a.get('/api/posts').expect(401);
  vi.spyOn(Date, 'now').mockReturnValue(second.expiresAt);
  try { await b.get('/api/jobs').expect(401); } finally { vi.restoreAllMocks(); }
  expect(first.token).not.toEqual(second.token);
});

it('reviews generated content, gates mock scheduling and charges repeat AI requests', async () => {
  const session = await request(app).post('/api/auth/demo').expect(200);
  const client = request.agent(app).set('Authorization', 'Bearer ' + session.body.token);
  const { body: [business] } = await client.get('/api/businesses');
  vi.stubEnv('AI_BASE_URL', 'https://provider.invalid');
  vi.stubEnv('AI_API_KEY', 'test');
  vi.stubEnv('AI_MODEL', 'test');
  const provider = vi.fn(async (_url, options) => {
    const generating = JSON.parse(options.body).messages[0].content.startsWith('Write');
    const result = generating ? { caption: 'Guaranteed results.', hashtags: [], cta: 'Visit us.' } : { findings: [] };
    return Response.json({ choices: [{ message: { content: JSON.stringify(result) } }] });
  });
  vi.stubGlobal('fetch', provider);
  try {
    const { body: post } = await client.post('/api/posts/generate').send({ topic: 'Workshops', businessId: business.id }).expect(201);
    const path = '/api/posts/' + post.id;
    expect(post.validationStatus).toBe('FAILED');
    await client.post(path + '/approve').send({ revision: 1 }).expect(409);
    await client.patch(path).send({ revision: 1, caption: 'We offer pottery workshops.' }).expect(200);
    await client.post(path + '/approve').send({ revision: 2 }).expect(200);
    const { body } = await client.post(path + '/schedule').send({
      revision: 2, platforms: ['FACEBOOK'], scheduledAt: new Date(Date.now() + 60000).toISOString(),
    }).expect(202);
    expect(body.jobs[0]).toMatchObject({ status: 'SCHEDULED', providerType: 'MOCK' });
    const other = await request(app).post('/api/auth/demo');
    const visitor = request.agent(app).set('Authorization', 'Bearer ' + other.body.token);
    await visitor.get('/api/jobs/' + body.jobs[0].id).expect(404);
    await visitor.get(path + '/history').expect(404);
    for (let i = 0; i < 4; i++) await client.post(path + '/validate').send({ revision: 2 }).expect(200);
    await client.post(path + '/validate').send({ revision: 2 }).expect(429);
    expect(provider).toHaveBeenCalledTimes(7);
  } finally { vi.unstubAllGlobals(); vi.unstubAllEnvs(); }
});
