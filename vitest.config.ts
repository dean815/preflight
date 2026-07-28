import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

/**
 * Two projects, because they need different environments.
 *
 * The previous single-project config was `environment: 'node'` with
 * `include: ['lib/**\/*.test.ts']`. Any test placed under `components/` did not
 * fail — it silently did not run, which is worse. Verified before changing it:
 * a probe test in components/ was invisible to the runner.
 *
 * JSX is handled by esbuild rather than @vitejs/plugin-react, which keeps a
 * dependency out and sidesteps the plugin's vite 8 peer requirement against
 * vitest 3's vite 7.
 */
export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('.', import.meta.url)) },
  },
  test: {
    projects: [
      {
        // lib/ is a pure library — no DOM, no React.
        extends: true,
        test: {
          name: 'lib',
          environment: 'node',
          include: ['lib/**/*.test.ts'],
        },
      },
      {
        extends: true,
        esbuild: { jsx: 'automatic' },
        test: {
          name: 'components',
          environment: 'jsdom',
          include: ['components/**/*.test.tsx', 'app/**/*.test.tsx'],
          setupFiles: ['./vitest.setup.ts'],
        },
      },
    ],
  },
});
