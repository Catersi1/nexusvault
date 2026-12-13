import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['pipeline/**/*.test.ts', 'components/**/*.test.ts', 'components/**/*.test.tsx', 'server/**/*.test.ts', 'utils/**/*.test.ts', 'services/**/*.test.ts', 'scripts/**/*.test.ts'],
  },
});
