import { defineConfig } from 'vitest/config';

// Hardware-in-the-loop tests: talk to a real MS-70CDR+ over USB MIDI (Node + JZZ).
// Run with `npm run test:hw`. Never part of `npm test`.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/hw/**/*.test.ts'],
    testTimeout: 60_000,
    hookTimeout: 120_000,
    fileParallelism: false,
  },
});
