import { expect, test } from '@playwright/test';
import path from 'node:path';

/**
 * Public, logged-out screens against a STAGING-backed frontend. Read-only by construction: every non-GET request
 * from the browser is aborted and reported. Opt-in: E2E_STAGING=1.
 */
const OUT = path.resolve(import.meta.dirname, '../../_archive/docs/old-new-switch/screenshots/staging');
test.skip(!process.env.E2E_STAGING, 'set E2E_STAGING=1 with a staging-backed server running');

const PAGES: [name: string, url: string][] = [
  ['home', '/'],
  ['courses', '/home/courses/682c37587030ad5fa362f3ce/class-8/mathematics-1/mathematical-tools-1'],
  ['login', '/login'],
  ['blog', '/blog'],
  ['faq', '/faq'],
  ['not-found', '/no-such-page'],
];

for (const theme of ['light', 'dark'] as const) {
  for (const width of [360, 1440]) {
    for (const [name, url] of PAGES) {
      test(`${name} ${theme} ${width}`, async ({ page, context, baseURL }) => {
        const blocked: string[] = [];
        await context.route('**/*', (route) => {
          const r = route.request();
          if (r.method() === 'GET' || r.method() === 'HEAD') return route.continue();
          blocked.push(`${r.method()} ${new URL(r.url()).pathname}`);
          return route.abort();
        });
        await context.addCookies([{ name: 'ek-theme', value: theme, url: baseURL! }]);
        await page.setViewportSize({ width, height: width === 360 ? 780 : 1000 });
        await page.goto(url);
        await page.waitForLoadState('networkidle');
        await page.waitForTimeout(800);
        await expect(page.locator('header')).toHaveCount(1);
        await expect(page.locator('footer')).toHaveCount(1);
        await expect(page.locator('main')).toHaveCount(1);
        const sideways = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(sideways, 'horizontal overflow').toBeLessThanOrEqual(0);
        if (name === 'courses') await expect(page.getByText(/\d+ videos?/).first()).toBeVisible();
        if (blocked.length) console.log(`${name}: blocked ${blocked.join(', ')}`);
        await page.screenshot({ path: path.join(OUT, `${name}-${theme}-${width}.png`), fullPage: width === 360 });
      });
    }
  }
}
