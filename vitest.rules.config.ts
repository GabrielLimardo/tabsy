import { defineConfig } from 'vitest/config';

// Tests de firestore.rules: necesitan el emulador (npm run test:rules lo levanta solo).
export default defineConfig({
  test: {
    include: ['rules-tests/**/*.test.ts'],
    environment: 'node',
    testTimeout: 20000,
    fileParallelism: false,
  },
});
