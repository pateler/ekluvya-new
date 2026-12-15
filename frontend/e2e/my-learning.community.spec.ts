import { expect, test } from '@playwright/test';
import { realErrors, shots, signIn } from './my-learning.helpers';

/**
 * Badges, study groups, live classes and reports on the LOCAL in-memory stack only (dev:local seed: 3 earned badges,
 * DPDP consent + "Class 8 Maths circle" with 3 sample classmates, 5 class-8 live classes, 2 finished tests).
 * Screens go to screenshots/my-learning/.
 */
test.skip(!process.env.E2E_LOCAL_AUTH, 'set E2E_LOCAL_AUTH=1 with the local in-memory stack running');
test.describe.configure({ mode: 'serial' });
test.use({ actionTimeout: 15_000, navigationTimeout: 30_000 });

const errors: string[] = [];

test('badges: summary, next up, filters by URL, categories', async ({ page }) => {
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  await signIn(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/my-learning/badges');
  await expect(page.getByRole('heading', { level: 1, name: 'Badges' })).toBeVisible();
  await expect(page.getByText(/\d+ of \d+ unlocked/).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Next up' })).toBeVisible();
  await expect(page.locator('[data-badge="videos_1"]').getByText(/Unlocked on/)).toBeVisible();
  await expect(page.locator('[data-badge="ml_chapters_1"]')).toBeVisible();
  await shots(page, 'badges');
  await page.getByRole('radio', { name: /^Unlocked/ }).click();
  await expect(page).toHaveURL(/show=unlocked/);
  await expect(page.locator('[data-badge="xp_1000"]')).toHaveCount(0);
  await expect(page.locator('[data-badge="streak_3"]')).toBeVisible();
});

test('groups: list, detail with short names and opt-in leaderboard, report dialog, join dialog from link', async ({ page }) => {
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  await signIn(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/my-learning/groups');
  await expect(page.getByRole('heading', { level: 1, name: 'Study Groups' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Class 8 Maths circle' })).toBeVisible();
  await shots(page, 'groups');

  await page.getByRole('link', { name: /Open group/ }).first().click();
  await expect(page).toHaveURL(/\/my-learning\/groups\/[a-f0-9]{24}$/);
  const members = page.getByRole('region', { name: 'Members' });
  await expect(members.getByText('Priya M')).toBeVisible();
  await expect(members.getByText('Sneha I')).toBeVisible();
  const board = page.getByRole('region', { name: 'Group leaderboard' });
  await expect(board.getByText('Priya M')).toBeVisible();
  await expect(board.getByText('Sneha I')).toHaveCount(0); // not opted in
  await expect(page.getByText('MATHS8AB')).toBeVisible(); // owner sees the code
  await shots(page, 'group-detail');

  await members.getByRole('button', { name: 'Report Rahul V' }).click();
  const dialog = page.getByRole('dialog', { name: 'Report Rahul V' });
  await expect(dialog.getByRole('radio', { name: 'Spam or advertising' })).toBeChecked();
  await shots(page, 'group-report', [1440, 360]);
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();

  await page.goto('/my-learning/groups?join=abc123');
  const join = page.getByRole('dialog', { name: 'Join with code' });
  await expect(join.getByRole('textbox', { name: 'Group code' })).toHaveValue('ABC123');
  await join.getByRole('button', { name: 'Cancel' }).click();
  await expect(page).not.toHaveURL(/join=/);
});

test('live: grouped by day, live now, join only when registered and open, reminder toggle, past tab', async ({ page }) => {
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  await signIn(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/my-learning/live');
  await expect(page.getByRole('heading', { level: 1, name: 'Live Classes' })).toBeVisible();
  await expect(page.getByText(/\d+ upcoming · \d+ live now/)).toBeVisible();
  const soon = page.getByRole('listitem').filter({ hasText: 'Quadratic Equations: doubt clearing' });
  await expect(soon.getByRole('link', { name: /Join Quadratic/ })).toHaveAttribute('href', /^https:\/\//);
  await expect(soon.getByRole('button', { name: 'Reminder on' })).toHaveAttribute('aria-pressed', 'true');
  const nowLive = page.getByRole('listitem').filter({ hasText: 'Force and motion, solved examples' });
  await expect(nowLive.getByText('Live now')).toBeVisible();
  await expect(nowLive.getByRole('link', { name: /Join/ })).toHaveCount(0); // not registered
  await shots(page, 'live');

  const later = page.getByRole('listitem').filter({ hasText: 'Exponents and powers revision' });
  await later.getByRole('button', { name: 'Remind me' }).click();
  await expect(later.getByRole('button', { name: 'Reminder on' })).toBeVisible();
  await expect(later.getByText(/Join opens in/)).toBeVisible();
  const download = page.waitForEvent('download');
  await later.getByRole('button', { name: 'Add to calendar' }).click();
  expect((await download).suggestedFilename()).toMatch(/\.ics$/);
  await later.getByRole('button', { name: 'Reminder on' }).click();
  await expect(later.getByRole('button', { name: 'Remind me' })).toBeVisible();

  await page.getByRole('radio', { name: 'Finished' }).click();
  await expect(page).toHaveURL(/when=past/);
  await expect(page.getByText('Integers: practice hour')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Remind me' })).toHaveCount(0);
  await shots(page, 'live-past', [1440, 360]);
});

test('reports at /reports and /app/reports: week, today, tests with report links, subjects, topics, badges', async ({ page }) => {
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  await signIn(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/reports');
  await expect(page).toHaveURL(/\/reports$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Reports' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'This week' })).toBeVisible();
  await expect(page.getByText('Tests taken')).toBeVisible();
  await expect(page.getByRole('table').getByRole('link', { name: /Review/ }).first()).toHaveAttribute('href', /^\/report\/[a-f0-9]{24}$/);
  await expect(page.getByRole('heading', { name: 'Needs revision' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Linear equations/ })).toHaveAttribute('href', '/app/topic/Linear%20equations');
  await expect(page.getByRole('link', { name: 'All badges' })).toBeVisible();
  await shots(page, 'reports');

  await page.goto('/app/reports');
  await expect(page.getByRole('heading', { level: 1, name: 'Reports' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Reports', exact: true }).first()).toHaveAttribute('aria-current', 'page');
});

test('no page errors', () => {
  expect(realErrors(errors)).toEqual([]);
});
