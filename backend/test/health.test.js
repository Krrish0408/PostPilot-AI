import { it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';

it('reports backend health', async () => {
  await request(app).get('/api/health').expect(200, { status: 'ok', message: 'PostPilot backend is running' });
});

it('returns a JSON 404', async () => {
  await request(app).get('/missing').expect(404, { error: 'Route not found' });
});

it('handles malformed JSON', async () => {
  await request(app).post('/api/health').type('json').send('{').expect(400, { error: 'Invalid request' });
});
