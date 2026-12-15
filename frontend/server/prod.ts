// npm start: production SSR from dist/ (run `npm run build` first).
import { start } from './index.js';

start(false).catch((err) => {
  console.error('[frontend] failed to start:', err);
  process.exit(1);
});
