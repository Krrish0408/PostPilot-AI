import { Worker, DelayedError, UnrecoverableError } from 'bullmq';
import { createRedisConnection } from '../config/redis.js';
import { publishing } from '../config/publishing.js';
import { queueName } from '../queues/publishing.js';
import { processDelivery } from '../services/delivery.js';

export function startConsumer(providers) {
  const connection = createRedisConnection({ maxRetriesPerRequest: null, commandTimeout: undefined });
  const worker = new Worker(queueName, async (job, token) => {
    let result;
    try {
      result = await processDelivery(job.data.publishingJobId, providers);
    } catch {
      // BullMQ persists thrown messages in Redis; never persist raw DB errors.
      throw new Error('Delivery interrupted; PostgreSQL reconciliation will resume it.');
    }
    if (result.waitUntil) {
      await job.moveToDelayed(result.waitUntil, token);
      throw new DelayedError();
    }
    if (result.failed) throw new UnrecoverableError('MOCK publication failed.');
    if (result.retry) throw new Error('Transient MOCK failure.');
  }, { connection, concurrency: publishing.concurrency });
  worker.on('error', () => console.error('Publishing worker connection or processing error.'));
  return { worker, async close() {
    try { await worker.close(); } finally { connection.disconnect(); }
  } };
}
