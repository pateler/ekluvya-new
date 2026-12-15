// npm run dev: SSR with Vite middleware (HMR).
import { start } from './index.js';

start(true).catch((err) => {
  console.error('[frontend] failed to start:', err);
  process.exit(1);
});
