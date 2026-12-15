import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Watch page on the LOCAL in-memory stack only: courses → watch, token on the stream request, locked and
 * "unavailable" states, bookmark and rating. The seed has no real media, so playback itself is not covered.
 */
const OUT = path.resolve(import.meta.dirname, '../../_archive/docs/old-new-switch/screenshots/batch-d');
const TOKENS = path.resolve(import.meta.dirname, '../../backend/.local-dev-tokens.json');
const EPISODE = 'ca0800'.padStart(24, '0');
test.skip(!process.env.E2E_LOCAL_AUTH, 'set E2E_LOCAL_AUTH=1 with the local in-memory stack running');

test.beforeEach(async ({ context, page }) => {
  const token = JSON.parse(fs.readFileSync(TOKENS, 'utf8')).student as string;
  await context.addInitScript((t) => window.localStorage.setItem('token', t), token);
  await page.setViewportSize({ width: 1440, height: 1000 });
});

const shots = async (page: Page, name: string) => {
  for (const [theme, width] of [['light', 1440], ['dark', 360]] as const) {
    await page.setViewportSize({ width, height: width === 360 ? 780 : 1000 });
    await page.evaluate((t) => {
      document.documentElement.dataset.theme = t;
      document.documentElement.classList.toggle('dark', t === 'dark');
    }, theme);
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${name} overflow @${width}`).toBeLessThanOrEqual(0);
    await page.screenshot({ path: path.join(OUT, `${name}-${theme}-${width}.png`), fullPage: width === 360 });
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
};

test('watch: stream carries the token, a failure state shows, bookmark and rate work', async ({ page }) => {
  const stream = page.waitForRequest((r) => r.url().includes('/api/videos/stream/'));
  await page.goto(`/app/watch/v/${EPISODE}`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  expect((await stream).headers().authorization).toMatch(/^Bearer /);
  await expect(page.getByRole('alert')).toContainText(/unavailable|subscri|locked|sign in/i);
  console.log('player state:', (await page.getByRole('alert').first().innerText()).replace(/\n/g, ' | '));
  const list = page.getByRole('region', { name: /More in this chapter/ });
  await expect(list.locator('[aria-current="true"]')).toContainText('Introduction');
  expect(await list.getByRole('listitem').count()).toBeGreaterThan(1);
  await shots(page, 'watch');
  await page.getByRole('button', { name: 'Add to My List' }).or(page.getByRole('button', { name: /bookmark|my list|save/i })).first().click();
  await expect(page.getByText('Saved to My List').first()).toBeVisible();
  await page.getByRole('button', { name: /^Rate/ }).click();
  await page.getByRole('dialog').getByRole('radio').nth(4).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Submit' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
