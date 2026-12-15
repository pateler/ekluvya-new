import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Parent dashboard on the LOCAL in-memory stack only (seeded sample family, rule T8 test OTP):
 * sign in → switch child → every tab → link a child by code → digest settings → print view.
 * Screens (sample data only) go to screenshots/parent/.
 */
const OUT = path.resolve(import.meta.dirname, '../../_archive/docs/old-new-switch/screenshots/parent');
const TOKENS = path.resolve(import.meta.dirname, '../../backend/.local-dev-tokens.json');
const PARENT = '9000000012';
test.skip(!process.env.E2E_LOCAL_AUTH, 'set E2E_LOCAL_AUTH=1 with the local in-memory stack running');
test.describe.configure({ mode: 'serial' });
test.use({ actionTimeout: 15_000, navigationTimeout: 30_000 });

const errors: string[] = [];
const TABS = [
  ['overview', 'Overview', 'Daily study minutes'],
  ['progress', 'Progress', 'Subject progress'],
  ['results', 'Results', 'Score trend'],
  ['performance', 'Performance', 'Last 30 days'],
  ['ai', 'AI analysis', 'Weekly AI summary'],
  ['settings', 'Settings', 'Weekly digest'],
] as const;

const shots = async (page: Page, name: string) => {
  for (const theme of ['light', 'dark'] as const) {
    for (const width of [1440, 768, 360]) {
      await page.setViewportSize({ width, height: width === 360 ? 780 : 1000 });
      await page.evaluate((t) => {
        document.documentElement.dataset.theme = t;
        document.documentElement.classList.toggle('dark', t === 'dark');
      }, theme);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(250);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${name} overflow @${width}`).toBeLessThanOrEqual(0);
      await page.screenshot({ path: path.join(OUT, `${name}-${theme}-${width}.png`), fullPage: true });
    }
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.evaluate(() => {
    document.documentElement.dataset.theme = 'light';
    document.documentElement.classList.remove('dark');
  });
};

test('parent signs in, switches child, visits every tab, links a child, saves settings and prints', async ({ page, request }) => {
  test.setTimeout(240_000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  await page.setViewportSize({ width: 1440, height: 1000 });
  // The server's fixed test code is for student accounts only (T8), so the two OTP calls are answered here
  // with the locally seeded parent's token. The screen and the request bodies are still the real ones.
  const parentToken = JSON.parse(fs.readFileSync(TOKENS, 'utf8')).parentDemo as string;
  const sent: Record<string, unknown>[] = [];
  await page.route('**/api/auth/send-otp', (route) => {
    sent.push(route.request().postDataJSON());
    return route.fulfill({ json: { success: true } });
  });
  await page.route('**/api/auth/verify-otp', (route) => {
    sent.push(route.request().postDataJSON());
    return route.fulfill({ json: { success: true, token: parentToken, user: { _id: '0000000000000000000de1001', first_name: 'Meera', role: 'parent' } } });
  });
  await page.goto('/login');
  await page.getByRole('link', { name: 'Sign in as a parent' }).click();
  await page.getByLabel('Mobile number', { exact: true }).fill(PARENT);
  await page.getByRole('button', { name: 'Get OTP' }).click();
  await page.getByLabel('One-time code').fill('111100');
  await page.getByRole('button', { name: /Verify/ }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'));
  expect(sent.map((body) => body.role)).toEqual(['parent', 'parent']);
  await page.goto('/parent');
  await expect(page.getByRole('heading', { level: 1, name: 'Parent dashboard' })).toBeVisible();

  // Switch child and back.
  const child = page.getByLabel('Child', { exact: true });
  await expect(page.getByRole('heading', { name: 'Aarav K' })).toBeVisible();
  await expect(page.getByText('Demo data')).toBeVisible();
  await expect(page.getByText('Class 7 · IIT JEE Foundation')).toBeVisible();
  await child.selectOption({ label: 'Diya K' });
  await expect(page.getByRole('heading', { name: 'Diya K' })).toBeVisible();
  await page.getByRole('tab', { name: 'Performance' }).click();
  await expect(page.getByText(/at least 5 students/)).toBeVisible();
  await child.selectOption({ label: 'Aarav K' });
  await expect(page.getByText('Class average', { exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Overview' }).click();

  for (const [id, tab, heading] of TABS) {
    await page.getByRole('tab', { name: tab, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(id === 'overview' ? '/parent(\\?|$)' : `/parent/${id}(\\?|$)`));
    await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    await page.waitForLoadState('networkidle');
    await shots(page, id);
  }

  // Keyboard: arrows move along the tabs; Back returns to the previously clicked tab.
  await page.getByRole('tab', { name: 'Settings' }).press('Home');
  await expect(page.getByRole('tab', { name: 'Overview' })).toBeFocused();
  await page.getByRole('tab', { name: 'Overview' }).press('ArrowRight');
  await expect(page).toHaveURL(/\/parent\/progress/);

  // Link a third child with a code made by the seeded student.
  const token = JSON.parse(fs.readFileSync(TOKENS, 'utf8')).student as string;
  const made = await request.post('/api/student/link-codes', { headers: { Authorization: `Bearer ${token}` } });
  expect(made.ok()).toBeTruthy();
  const code = (await made.json()).data.code as string;
  await page.getByRole('tab', { name: 'Settings' }).click();
  await page.getByLabel('Link code').fill(code);
  await page.getByRole('button', { name: 'Link child' }).click();
  await expect(page.getByRole('button', { name: /^Unlink Ananya/ })).toBeVisible();

  // Digest settings are saved and survive a reload.
  await page.getByLabel(/In the app/).check();
  await page.getByRole('button', { name: 'Save settings' }).click();
  await expect(page.getByText('Settings saved.')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel(/In the app/)).toBeChecked();
  await page.getByRole('button', { name: /^Unlink Ananya/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Unlink', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Unlink Ananya/ })).toHaveCount(0);

  // Print view: overview, results and summary together, without the app frame on paper.
  await page.goto('/parent');
  await page.getByRole('button', { name: 'Download report' }).click();
  for (const name of ['Daily study minutes', 'Exam results', 'Weekly AI summary']) await expect(page.getByRole('heading', { name })).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('footer')).toBeHidden();
  await page.screenshot({ path: path.join(OUT, 'print-view.png'), fullPage: true });
  await page.emulateMedia({ media: 'screen' });

  // Old addresses land on the new tabs.
  await page.goto('/parent/billing');
  await expect(page).toHaveURL(/\/parent\/settings/);

  // Hindi renders without overflow.
  await page.goto('/parent');
  await page.getByRole('button', { name: 'हिन्दी' }).click();
  await expect(page.getByRole('tab', { name: 'सारांश' })).toBeVisible();
  await page.setViewportSize({ width: 360, height: 780 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  expect(errors.filter((e) => !e.includes('#419')), errors.join('\n')).toEqual([]);
});

test('a signed-in student gets a 403 screen', async ({ page, context }) => {
  const token = JSON.parse(fs.readFileSync(TOKENS, 'utf8')).student as string;
  await context.addInitScript((t) => window.localStorage.setItem('token', t), token);
  await page.goto('/parent');
  await expect(page.getByRole('heading', { name: 'You do not have access' })).toBeVisible();
  await expect(page.getByText('Daily study minutes')).toHaveCount(0);
});
