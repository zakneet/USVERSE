import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: {
    environment: 'node',
    include: process.env.INTEGRATION ? ['tests/integration/**/*.test.ts'] : ['src/**/*.test.ts'],
    // Whole games are played in some tests: a busy or small machine needs time for them.
    testTimeout: process.env.INTEGRATION ? 30000 : 60000,
  },
});
