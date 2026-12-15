import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

/**
 * The common frame on real screens, LOCAL in-memory stack (backend dev:local + a frontend proxying to it).
 * Public screens logged out; exam/player with the local student token. Screens go to screenshots/frame/.
 */
const OUT = path.resolve(import.meta.dirname, '../../_archive/docs/old-new-switch/screenshots/frame');
const TOKENS = path.resolve(import.meta.dirname, '../../backend/.local-dev-tokens.json');
test.skip(!process.env.E2E_LOCAL_AUTH, 'set E2E_LOCAL_AUTH=1 with the local in-memory stack running');

const ID = (s: string) => `000000000000000000${s}`;
const PAGES: [name: string, url: string, signedIn?: boolean][] = [
  ['home', '/'],
  ['login', '/login'],
  ['courses', `/home/courses/${ID('ca0101')}/class-8/maths/mathematical-tools`],
  ['blog', '/blog'],
  ['pricing', '/#pricing'],
  ['not-found', '/no-such-page'],
  ['exam', '/app/exam', true],
  ['player', `/app/watch/v/${ID('ca0800')}`, true],
];

for (const theme of ['light', 'dark'] as const) {
  for (const width of [360, 1440]) {
    for (const [name, url, signedIn] of PAGES) {
      test(`${name} ${theme} ${width}`, async ({ page, context, baseURL }) => {
        await context.addCookies([{ name: 'ek-theme', value: theme, url: baseURL! }]);
        if (signedIn) {
          const token = JSON.parse(fs.readFileSync(TOKENS, 'utf8')).student as string;
          await context.addInitScript((t) => window.localStorage.setItem('token', t), token);
        }
        await page.setViewportSize({ width, height: width === 360 ? 780 : 1000 });
        await page.goto(url);
        await page.waitForLoadState('networkidle');
        await page.waitForTimeout(500);
        await expect(page.locator('header')).toHaveCount(1);
        await expect(page.locator('footer')).toHaveCount(1);
        await expect(page.locator('main')).toHaveCount(1);
        await expect(page.getByText(/Start (7-Day )?Free Trial/)).toHaveCount(0);
        const sideways = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(sideways, 'horizontal overflow').toBeLessThanOrEqual(0);
        if (width === 1440 && name !== 'player') {
          await expect(page.locator('aside.ek-side [data-logo="horizontal"]')).toBeVisible();
        }
        await page.screenshot({ path: path.join(OUT, `${name}-${theme}-${width}.png`), fullPage: name !== 'pricing' && width === 360 });
      });
    }
  }
}

test('sidebar: collapse is remembered, rail on tablet, drawer on phones', async ({ page }) => {
  const width = () => page.locator('aside.ek-side').evaluate((e) => e.getBoundingClientRect().width);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/blog');
  await page.waitForLoadState('networkidle');
  expect(await width()).toBe(264);
  await page.getByRole('button', { name: 'Collapse or expand sidebar' }).click();
  expect(await width()).toBe(96);
  await page.reload();
  expect(await width()).toBe(96);
  await page.evaluate(() => localStorage.removeItem('ek-sidebar'));
  await page.setViewportSize({ width: 800, height: 900 });
  await page.reload();
  await page.waitForLoadState('networkidle');
  expect(await width()).toBe(96);
  await page.setViewportSize({ width: 360, height: 780 });
  await expect(page.locator('aside.ek-side')).toBeHidden();
  await page.getByRole('button', { name: 'Open menu' }).click();
  await expect(page.getByRole('dialog').getByRole('link', { name: 'About us' })).toBeVisible();
});
