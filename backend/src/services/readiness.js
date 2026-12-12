import { prisma } from '../config/database.js';
import { redis } from '../config/redis.js';

async function probe(check) {
  let timer;
  try {
    return await Promise.race([
      check(),
      new Promise(resolve => { timer = setTimeout(() => resolve(false), 4000); }),
    ]);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function checkReadiness() {
  const [database, cache] = await Promise.all([
    probe(async () => {
      await prisma.$queryRaw`SELECT 1`;
      return true;
    }),
    probe(async () => (await redis.ping()) === 'PONG'),
  ]);
  return { database, redis: cache };
}
