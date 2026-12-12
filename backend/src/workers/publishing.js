import { startConsumer } from './consumer.js';
import { closeProducer, reconcile } from '../queues/publishing.js';
import { publishing } from '../config/publishing.js';
import { prisma } from '../config/database.js';

import { checkServiceConfig } from '../config/env.js';

checkServiceConfig();
const consumer = startConsumer();
let stopping = false;
let timer;
let activeScan;
function scan() {
  activeScan = reconcile().catch(() => console.error('Dispatch interrupted; will reconcile again.'))
    .finally(() => { if (!stopping) timer = setTimeout(scan, publishing.reconcileMs); });
}
scan();

async function shutdown() {
  if (stopping) return;
  stopping = true;
  clearTimeout(timer);
  await consumer.close();
  await activeScan;
  await closeProducer();
  await prisma.$disconnect();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
