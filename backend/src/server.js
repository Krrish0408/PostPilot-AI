import { closeProducer } from "./queues/publishing.js";

import { app } from './app.js';
import { serverPort, checkServiceConfig } from './config/env.js';
import { hasDemoCredentials } from './routes/auth.js';
import { prisma } from './config/database.js';
import { redis } from './config/redis.js';

checkServiceConfig();
if (process.env.NODE_ENV === 'production' && !hasDemoCredentials()) throw new Error('Configure DEMO_USERNAME and a strong DEMO_PASSWORD.');
const port = serverPort();
const server = app.listen(port, '0.0.0.0', () => console.log(`PostPilot API listening on port ${port}`));

let shuttingDown = false;
function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  setTimeout(() => process.exit(1), 10000).unref();
  server.close(async () => {
    redis.disconnect();
    await closeProducer();

    await prisma.$disconnect();
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
