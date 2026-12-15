import { createApp } from './app.js';
import { env } from './env.js';

export async function start(dev: boolean): Promise<void> {
  const app = await createApp({ dev });
  app.listen(env.PORT, () => {
    console.log(`[frontend] ${dev ? 'dev (Vite HMR)' : 'production'} SSR on http://localhost:${env.PORT} · API → ${env.BACKEND_URL}`);
  });
}
