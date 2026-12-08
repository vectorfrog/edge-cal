import { defineConfig } from 'vitest/config';

// Only run this project's tests. Project skills linked under .claude/ carry
// their own test files that need a different working directory.
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
  },
});
