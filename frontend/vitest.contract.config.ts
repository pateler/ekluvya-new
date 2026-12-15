import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfigFn from './vite.config.ts';

const viteConfig = viteConfigFn({ mode: 'test', command: 'serve' });

// Client API functions against the real backend (npm run test:contract). Not part of the fast unit run.
export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      include: ['contract/**/*.contract.test.ts'],
      globalSetup: ['contract/globalSetup.ts'],
      environment: 'node',
      fileParallelism: false,
      testTimeout: 30_000,
      hookTimeout: 240_000,
    },
  }),
);
