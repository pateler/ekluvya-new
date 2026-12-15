/** SSR host settings. The host has no database: API calls, SSR data and SEO files come from the backend. */
import fs from 'node:fs';
import path from 'node:path';

// frontend/.env (optional). Real environment variables win: loadEnvFile does not override them.
const envFile = path.resolve(import.meta.dirname, import.meta.dirname.includes(`${path.sep}dist${path.sep}`) ? '../../../.env' : '../.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

const int = (value: string | undefined, fallback: number) => {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 && n < 65536 ? n : fallback;
};

export const env = {
  PORT: int(process.env.PORT, 5173),
  /** The single API (backend/). /api/* and /sitemap.xml are streamed there. */
  BACKEND_URL: (process.env.BACKEND_URL?.trim() || 'http://localhost:5000').replace(/\/+$/, ''),
};
