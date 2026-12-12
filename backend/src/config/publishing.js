import './env.js';

function positive(name, fallback, max) {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isSafeInteger(value) || value < 1 || value > max) throw new Error('Invalid ' + name);
  return value;
}

if ((process.env.PUBLISH_PROVIDER || 'mock') !== 'mock') throw new Error('Only MOCK publishing is supported.');
export const publishing = {
  attempts: positive('PUBLISH_MAX_ATTEMPTS', 3, 10),
  backoff: positive('PUBLISH_BACKOFF_MS', 2000, 300000),
  concurrency: positive('PUBLISH_WORKER_CONCURRENCY', 2, 32),
  reconcileMs: positive('PUBLISH_RECONCILE_MS', 10000, 300000),
};
