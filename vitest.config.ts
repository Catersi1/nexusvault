import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['pipeline/**/*.test.ts', 'components/kg/**/*.test.ts', 'server/**/*.test.ts', 'utils/**/*.test.ts', 'services/**/*.test.ts', 'scripts/**/*.test.ts'],
  },
});
