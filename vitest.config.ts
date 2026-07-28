import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // lib/ is a pure library — node environment, no jsdom, no React.
    environment: 'node',
    include: ['lib/**/*.test.ts'],
  },
});
