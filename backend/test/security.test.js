import { randomBytes } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { allowedOrigins, serverPort } from '../src/config/env.js';

let credentials;
beforeEach(() => {
  credentials = { username: 'reviewer', password: randomBytes(24).toString('base64url') };
  vi.stubEnv('DEMO_USERNAME', credentials.username);
  vi.stubEnv('DEMO_PASSWORD', credentials.password);
});
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });
const login = body => request(app).post('/api/auth/login').send(body);

it('requires authentication across all private router groups', async () => {
  for (const [method, path] of [
    ['get', 'businesses'], ['get', 'posts'], ['post', 'posts/generate'], ['post', 'posts/id/approve'],
    ['post', 'posts/id/publish'], ['post', 'posts/id/schedule'], ['get', 'jobs'], ['get', 'dashboard/stats'],
  ]) await request(app)[method]('/api/' + path).expect(401);
});

it('issues an opaque expiring session, rejects unknown tokens and revokes logout server-side', async () => {
  const { body } = await login(credentials).expect('Cache-Control', 'no-store').expect(200);
  const auth = 'Bearer ' + body.token;
  await request(app).get('/api/auth/session').set('Authorization', auth).expect(200, { expiresAt: body.expiresAt });
  await request(app).get('/api/auth/session').set('Authorization', 'Bearer ' + randomBytes(32).toString('base64url')).expect(401);
  await request(app).post('/api/auth/logout').set('Authorization', auth).expect(200);
  await request(app).get('/api/auth/session').set('Authorization', auth).expect(401);
  const second = await login(credentials).expect(200);
  vi.spyOn(Date, 'now').mockReturnValue(second.body.expiresAt);
  await request(app).get('/api/auth/session').set('Authorization', 'Bearer ' + second.body.token).expect(401);
});

it('fails closed without configured credentials', async () => {
  vi.stubEnv('DEMO_PASSWORD', '');
  await login(credentials).expect(503, { error: 'Demo login is not configured.' });
});

it('permits an exact frontend origin, rejects other browser origins and limits body size', async () => {
  const origin = allowedOrigins()[0];
  await request(app).options('/api/posts').set('Origin', origin).set('Access-Control-Request-Method', 'POST')
    .expect('Access-Control-Allow-Origin', origin).expect(204);
  await request(app).post('/api/auth/login').set('Origin', 'https://unlisted.example').send(credentials).expect(403);
  await login({ password: 'x'.repeat(150000) }).expect(413, { error: 'Invalid request' });
  const health = await request(app).get('/api/health').expect('X-Content-Type-Options', 'nosniff').expect(200);
  expect(health.headers['x-powered-by']).toBeUndefined();
});

it('requires explicit production TLS origins and the host port', () => {
  const production = { NODE_ENV: 'production' };
  for (const origin of ['', '*', 'http://example.com', 'https://*.example.com', 'https://example.com/path']) {
    expect(() => allowedOrigins({ ...production, CORS_ORIGINS: origin })).toThrow();
  }
  expect(allowedOrigins({ ...production, CORS_ORIGINS: 'https://demo.example' })).toEqual(['https://demo.example']);
  expect(() => serverPort(production)).toThrow();
  expect(serverPort({ ...production, PORT: '8080' })).toBe(8080);
});

it('shares the AI budget across authenticated generation and review requests', async () => {
  const { body } = await login(credentials).expect(200);
  const auth = 'Bearer ' + body.token;
  for (let i = 0; i < 20; i++) {
    // Invalid request bodies exercise the limiter without calling AI or PostgreSQL.
    await request(app).post('/api/posts/generate').set('Authorization', auth).send({}).expect(400);
  }
  await request(app).post('/api/posts/id/validate').set('Authorization', auth).send({}).expect(429);
});

it('limits failed sign-ins without revealing which credential was wrong', async () => {
  let response;
  for (let i = 0; i < 11; i++) {
    response = await login({ ...credentials, password: 'incorrect' });
    if (response.status === 429) break;
    expect(response.body).toEqual({ error: 'Invalid credentials.' });
  }
  expect(response.status).toBe(429);
});
