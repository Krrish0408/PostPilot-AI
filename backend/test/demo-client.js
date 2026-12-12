import { randomBytes } from 'node:crypto';
import request from 'supertest';

// Test-process-only credentials. Use the real login route; never bypass auth.
export async function demoClient(app) {
  process.env.DEMO_USERNAME = 'test-reviewer';
  process.env.DEMO_PASSWORD = randomBytes(32).toString('hex');
  const { body } = await request(app).post('/api/auth/login').send({
    username: process.env.DEMO_USERNAME, password: process.env.DEMO_PASSWORD,
  }).expect(200);
  return request.agent(app).set('Authorization', 'Bearer ' + body.token);
}
