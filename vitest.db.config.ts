import { defineConfig } from 'vitest/config';

// Database policy tests against a local PostgreSQL (see docs/PHASE3_SETUP.md).
export default defineConfig({
  test: { include: ['supabase/tests/**/*.test.ts'], environment: 'node', fileParallelism: false, testTimeout: 30_000, hookTimeout: 90_000 },
});
