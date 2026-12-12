import './env.js';
import Redis from 'ioredis';

export function createRedisConnection(options = {}) {
  const client = new Redis(process.env.REDIS_URL || 'redis://localhost:6379', {
    lazyConnect: true,
    connectTimeout: 3000,
    commandTimeout: 3000,
    maxRetriesPerRequest: 1,
    ...options,
  });
  // Do not print connection errors: hosted URLs can contain credentials.
  client.on('error', () => {});
  return client;
}

export const redis = createRedisConnection();
