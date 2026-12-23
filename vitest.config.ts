import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: [
      'packages/*/test/**/*.test.ts',
      'regions/*/test/**/*.test.ts',
      'apps/*/test/**/*.test.ts',
    ],
    environment: 'node',
    // Leave room for transforms and competing jobs on shared runners.
    maxWorkers: process.env.CI ? '50%' : '75%',
  },
});
