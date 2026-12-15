import { defineConfig } from '@playwright/test';

/**
 * Smoke flows against the real stack. Needs the backend running and seeded first:
 *   cd ../backend && npm run seed:dev && npm start
 * The frontend dev server is started here (or reused). Uses the installed Chrome (E2E_CHANNEL=msedge for Edge),
 * so no browser download is needed.
 */
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5173',
    channel: process.env.E2E_CHANNEL ?? 'chrome',
    trace: 'retain-on-failure',
  },
  // E2E_BASE_URL given = servers are already running (e.g. against staging or dev:local): start nothing.
  webServer: process.env.E2E_BASE_URL ? undefined : {
    command: 'npm run dev',
    url: 'http://localhost:5173/healthz',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
