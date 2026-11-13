import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    // The crossability proof drives the real sim through 500 runs; give it room.
    testTimeout: 300_000,
  },
});
