import { beforeEach, expect, it, vi } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { prisma } from '../src/config/database.js';
import { redis } from '../src/config/redis.js';

vi.mock('../src/config/database.js', () => ({ prisma: { $queryRaw: vi.fn() } }));
vi.mock('../src/config/redis.js', () => ({ redis: { ping: vi.fn() } }));

beforeEach(() => {
  prisma.$queryRaw.mockResolvedValue([{ result: 1 }]);
  redis.ping.mockResolvedValue('PONG');
});

it.each([[true, true], [false, true], [true, false], [false, false]])(
  'reports database=%s and redis=%s without returning raw errors', async (database, cache) => {
    if (!database) prisma.$queryRaw.mockRejectedValue(new Error('private DB detail'));
    if (!cache) redis.ping.mockRejectedValue(new Error('private Redis detail'));
    const ready = database && cache;
    await request(app).get('/api/ready').expect(ready ? 200 : 503, {
      status: ready ? 'ready' : 'unavailable', checks: { database, redis: cache },
    });
    expect(prisma.$queryRaw).toHaveBeenCalled();
    expect(redis.ping).toHaveBeenCalled();
  },
);
