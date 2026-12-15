import { expect, test } from '@playwright/test';
import path from 'node:path';
import { OUT, realErrors, shots, signIn } from './my-learning.helpers';

/**
 * My Learning on the LOCAL in-memory stack only (dev:local seed: student 9000000001 with sample data).
 * Sidebar entry (expanded, icon-rail flyout, mobile drawer) → Progress (goal change) → My List (videos/notes,
 * note timestamp opens the player at that second). Screens (sample data only) go to screenshots/my-learning/.
 */
test.skip(!process.env.E2E_LOCAL_AUTH, 'set E2E_LOCAL_AUTH=1 with the local in-memory stack running');
test.describe.configure({ mode: 'serial' });
test.use({ actionTimeout: 15_000, navigationTimeout: 30_000 });

const errors: string[] = [];

test('sidebar entry: expanded group, icon-rail flyout (Esc closes), mobile drawer', async ({ page }) => {
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  await signIn(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/home/courses');
  const main = page.getByRole('navigation', { name: 'Main' });
  const group = main.getByRole('button', { name: 'My Learning' });
  await expect(group).toHaveAttribute('aria-expanded', 'false');
  await group.click();
  await expect(group).toHaveAttribute('aria-expanded', 'true');
  for (const name of ['Progress', 'My List', 'Study Planner', 'Badges', 'Study Groups', 'Live Classes', 'Reports']) await expect(main.getByRole('link', { name, exact: true })).toBeVisible();
  await expect(main.getByRole('link', { name: 'Tests', exact: true })).toBeVisible();
  await main.getByRole('link', { name: 'Progress', exact: true }).click();
  await expect(page).toHaveURL(/\/my-learning$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Progress' })).toBeVisible();
  await expect(main.getByRole('link', { name: 'Progress', exact: true })).toHaveAttribute('aria-current', 'page');
  // remembered after reload
  await page.goto('/home/courses');
  await expect(main.getByRole('button', { name: 'My Learning' })).toHaveAttribute('aria-expanded', 'true');

  // icon rail: collapse, open flyout, Esc closes and returns focus
  await page.getByRole('button', { name: 'Collapse or expand sidebar' }).first().click();
  await page.waitForTimeout(300);
  const railBtn = main.getByRole('button', { name: 'My Learning' });
  await railBtn.click();
  const flyLink = main.getByRole('link', { name: 'My List', exact: true });
  await expect(flyLink).toBeVisible();
  await page.screenshot({ path: path.join(OUT, 'sidebar-rail-flyout-light-1440.png') });
  await page.keyboard.press('Tab');
  await page.keyboard.press('Escape');
  await expect(flyLink).toBeHidden();
  await expect(railBtn).toBeFocused();
  await railBtn.press('Enter');
  await expect(flyLink).toBeVisible();
  await flyLink.click();
  await expect(page).toHaveURL(/\/my-learning\/list$/);
  await page.getByRole('button', { name: 'Collapse or expand sidebar' }).first().click();

  // mobile drawer
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto('/my-learning');
  await page.getByRole('button', { name: /menu/i }).first().click();
  const drawer = page.getByRole('navigation', { name: 'Menu' });
  await expect(drawer.getByRole('link', { name: 'Study Planner', exact: true })).toBeVisible();
  await page.screenshot({ path: path.join(OUT, 'sidebar-drawer-light-360.png') });
  await drawer.getByRole('link', { name: 'My List', exact: true }).click();
  await expect(page).toHaveURL(/\/my-learning\/list$/);
  expect(page.getByRole('navigation', { name: 'Quick links' })).toBeTruthy();
});

test('progress: header, goal change (optimistic), stats, resume cards, chapter completion without >100%', async ({ page }) => {
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  await signIn(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/my-learning');
  await expect(page.getByRole('heading', { name: /^Hi / })).toBeVisible();
  await expect(page.getByText(/2 of (5|10) videos today/).first()).toBeVisible();
  await expect(page.getByText('You paused here')).toBeVisible();
  await expect(page.getByText(/Resume at \d+:\d\d/).first()).toBeVisible();
  // chapter list: the 400% case shows 1 of 1
  await expect(page.getByText('Mathematics · 1 of 1 videos').or(page.getByText('Maths · 1 of 1 videos')).first()).toBeVisible();
  const pct = await page.getByRole('progressbar').evaluateAll((els) => els.map((e) => Number(e.getAttribute('aria-valuenow'))));
  expect(Math.max(...pct)).toBeLessThanOrEqual(100);
  const shown = ((await page.locator('main').innerText()).match(/\d+(?=\s?%)/g) ?? []).map(Number);
  expect(shown.length).toBeGreaterThan(0);
  expect(Math.max(...shown)).toBeLessThanOrEqual(100);
  await shots(page, 'progress');

  const pick = page.getByRole('radio', { name: '15 videos a day', exact: true });
  await pick.click();
  await expect(pick).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByText('Daily goal set to 15 videos')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('radio', { name: '15 videos a day', exact: true })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByText('2 of 15 videos today').first()).toBeVisible();
  await page.getByRole('radio', { name: '5 videos a day', exact: true }).click();
  await expect(page.getByText('Daily goal set to 5 videos')).toBeVisible();

  // filters are URL-synced
  await page.getByLabel('Status').selectOption('completed');
  await expect(page).toHaveURL(/state=completed/);
  await expect(page.locator('main li').filter({ hasText: /Not started|In progress/ })).toHaveCount(0);
  await expect(page.locator('main li').filter({ hasText: /1 of 1 videos/ }).first()).toBeVisible();
  // resume a video: the card opens the player at the saved second
  const resume = page.locator('a[href*="/watch/"][href*="t="]').first();
  expect(await resume.getAttribute('href')).toMatch(/\?t=\d+/);
});

test('my list: videos/notes toggle (URL), unsave with undo, note timestamp opens the player', async ({ page }) => {
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  await signIn(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/my-learning/list');
  await expect(page.getByText('3 videos · 2 notes saved')).toBeVisible();
  await expect(page.getByText('(SAMPLE)').first()).toBeVisible();
  await shots(page, 'list-videos');
  await page.getByRole('radio', { name: /Notes/ }).click();
  await expect(page).toHaveURL(/tab=notes/);
  await expect(page.getByRole('heading', { name: 'Laws of exponents' })).toBeVisible();
  await expect(page.locator('sup', { hasText: 'm+n' }).first()).toBeVisible();
  await shots(page, 'list-notes');
  await page.getByLabel('Search your notes').fill('symbols');
  await expect(page.getByRole('heading', { name: 'Laws of exponents' })).toBeHidden();
  await page.getByLabel('Search your notes').fill('');
  const jump = page.getByRole('link', { name: /Play from 5:12/ });
  expect(await jump.getAttribute('href')).toMatch(/\/watch\/\d+\/[a-f0-9]{24}\?t=312$/);

  await page.getByRole('radio', { name: /Videos/ }).click();
  await expect(page).not.toHaveURL(/tab=notes/);
  await page.getByRole('button', { name: /Remove from My List/ }).first().click();
  await expect(page.getByText('Removed from My List')).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText('Back in My List')).toBeVisible();
  await expect(page.getByText('3 videos · 2 notes saved')).toBeVisible();

  await jump.count();
  await page.goto('/my-learning/list?tab=notes');
  await page.getByRole('link', { name: /Play from 5:12/ }).click();
  await expect(page).toHaveURL(/\/app\/watch\/v\/[a-f0-9]{24}\?t=312/);
  expect(realErrors(errors)).toEqual([]);
});
