import { availableParallelism } from 'node:os';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  define: { __DEV_TOOLS__: 'true' },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    // The fairness shards are CPU-bound. Leave two cores free so the machine stays usable.
    maxWorkers: Math.max(1, availableParallelism() - 2),
  },
});
