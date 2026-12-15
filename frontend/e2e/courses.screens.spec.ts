import { test } from '@playwright/test';
import path from 'node:path';

// Public Courses screens (old-site /home/courses family) at 360/768/1440 in both themes, logged out.
const OUT = process.env.SCREENSHOT_DIR ?? path.resolve(import.meta.dirname, '../../_archive/docs/old-new-switch/screenshots');
const WIDTHS = [360, 768, 1440];

for (const theme of ['light', 'dark'] as const) {
  for (const width of WIDTHS) {
    test(`courses ${theme} ${width}`, async ({ page, context, baseURL }) => {
      await context.addCookies([{ name: 'ek-theme', value: theme, url: baseURL! }]);
      await page.setViewportSize({ width, height: width === 360 ? 780 : width === 768 ? 1024 : 1000 });
      await page.goto(process.env.COURSES_PATH ?? '/home/courses');
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(800);
      await page.screenshot({ path: path.join(OUT, `courses-${theme}-${width}.png`), fullPage: width !== 1440 });
    });
  }
}
