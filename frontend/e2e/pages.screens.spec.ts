import { test } from '@playwright/test';
import path from 'node:path';

// Screenshots of PAGES (comma-separated paths) at WIDTHS in both themes into screenshots/<BATCH>/ (logged out).
const BATCH = process.env.BATCH ?? 'misc';
const OUT = path.resolve(import.meta.dirname, '../../_archive/docs/old-new-switch/screenshots', BATCH);
const PAGES = (process.env.PAGES ?? '/').split(',');
const WIDTHS = (process.env.WIDTHS ?? '360,768,1440').split(',').map(Number);

for (const theme of ['light', 'dark'] as const) {
  for (const width of WIDTHS) {
    for (const p of PAGES) {
      test(`${p} ${theme} ${width}`, async ({ page, context, baseURL }) => {
        await context.addCookies([{ name: 'ek-theme', value: theme, url: baseURL! }]);
        await page.setViewportSize({ width, height: width === 360 ? 780 : width === 768 ? 1024 : 1000 });
        await page.goto(p);
        await page.waitForLoadState('networkidle');
        // Scroll through once so lazy images load before a full-page capture.
        const height = await page.evaluate(() => document.body.scrollHeight);
        for (let y = 0; y < height; y += 500) {
          await page.mouse.wheel(0, 500);
          await page.waitForTimeout(40);
        }
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.waitForLoadState('networkidle');
        await page.waitForTimeout(600);
        const name = p === '/' ? 'home' : p.replace(/^\//, '').replace(/[^a-z0-9]+/gi, '-');
        await page.screenshot({ path: path.join(OUT, `${name}-${theme}-${width}.png`), fullPage: width !== 1440 });
      });
    }
  }
}
