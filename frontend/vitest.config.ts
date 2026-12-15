import { configDefaults, defineConfig, mergeConfig } from 'vitest/config';
import viteConfigFn from './vite.config.ts';

const viteConfig = viteConfigFn({ mode: 'test', command: 'serve' });

// Fast unit run (npm test). The contract suite needs the backend harness: npm run test:contract.
export default mergeConfig(viteConfig, defineConfig({ test: { exclude: [...configDefaults.exclude, 'contract/**', 'e2e/**'] } }));
