import { Queue } from 'bullmq';
import { createRedisConnection } from '../config/redis.js';
import { publishing } from '../config/publishing.js';
import { prisma } from '../config/database.js';

export const queueName = 'postpilot-mock-publishing';
export const pendingStates = ['QUEUED', 'SCHEDULED', 'PROCESSING'];
let connection;
let queue;
let connecting;
async function producer() {
  connection ??= createRedisConnection({ enableOfflineQueue: false });
  if (connection.status === 'wait') {
    connecting = connection.connect().finally(() => { connecting = undefined; });
  }
  if (connecting) await connecting;
  if (connection.status !== 'ready') throw new Error('Dispatch connection unavailable.');
  if (!queue) {
    queue = new Queue(queueName, { connection, skipWaitingForReady: true });
    queue.on('error', () => {});
  }
  return queue;
}

export async function dispatch(row, target) {
  if (!pendingStates.includes(row.status)) return;
  target ??= await producer();
  const job = await target.add('publish', { publishingJobId: row.id }, {
    jobId: row.id, attempts: row.maxAttempts,
    delay: Math.max(0, (row.scheduledAt?.getTime() ?? 0) - Date.now()),
    backoff: { type: 'exponential', delay: publishing.backoff },
    removeOnComplete: { age: 3600, count: 1000 }, removeOnFail: { age: 86400, count: 1000 },
  });
  // A Redis-side stall or infrastructure exception may exhaust the Redis job
  // before the database operation is terminal. Retry the same ID, never a copy.
  const state = await job.getState();
  if (state === 'failed' || state === 'completed') {
    const current = await prisma.publishingJob.findUnique({ where: { id: row.id }, select: { status: true } });
    if (current && pendingStates.includes(current.status)) await job.retry(state);
  }
}

export async function reconcile(send = dispatch) {
  let cursor;
  let interrupted = false;
  while (true) {
    const rows = await prisma.publishingJob.findMany({
      where: { status: { in: pendingStates }, ...(cursor && { id: { gt: cursor } }) },
      take: 100, orderBy: { id: 'asc' },
    });
    for (const row of rows) {
      try { await send(row); } catch { interrupted = true; }
    }
    if (rows.length < 100) break;
    cursor = rows.at(-1).id;
  }
  if (interrupted) throw new Error('Some dispatches remain pending.');
}

export async function closeProducer() {
  try { await queue?.close(); } finally { connection?.disconnect(); }
}
