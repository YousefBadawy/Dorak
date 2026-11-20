import { defineConfig } from 'vitest/config';

// Each test file boots its own in-memory Postgres (PGlite, WebAssembly), which takes a moment.
export default defineConfig({
  test: {
    testTimeout: 30_000,
    hookTimeout: 60_000,
    maxWorkers: 3,
    minWorkers: 1,
  },
});
