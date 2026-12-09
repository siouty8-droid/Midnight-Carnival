import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/unit/**/*.test.ts', 'tests/seeds/**/*.test.ts'],
    environment: 'node',
    testTimeout: 60000,
  },
});
