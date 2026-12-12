import { defineConfig } from 'vitest/config';

export default defineConfig({ test: { include: ['integration/*.integration.js'], testTimeout: 30000 } });
