import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Audit phase 4: the "Parent / Teacher" username login. LOCAL in-memory stack only (npm run dev:local seeds the demo
 * logins, which never exist on staging or production). Covers: keyboard tabs that fit 360 px, show/hide password,
 * demo teacher -> /teacher, demo parent honouring ?next=, the generic error, lockout countdown, the neutral forgot
 * flow, and an admin-made account signing in with its temporary password and being forced to /change-password.
 * Serial on purpose: the server allows 10 sign-in attempts a minute per IP and this file uses 8 (each
 * test signs out, so a rerun meets no device-conflict step); wait a minute between runs.
 */
const OUT = path.resolve(import.meta.dirname, '../../_archive/docs/old-new-switch/screenshots/audit');
const TOKENS = path.resolve(import.meta.dirname, '../../backend/.local-dev-tokens.json');
test.skip(!process.env.E2E_LOCAL_AUTH, 'set E2E_LOCAL_AUTH=1 with the local in-memory stack running');
test.describe.configure({ mode: 'serial' });
test.use({ actionTimeout: 15_000, navigationTimeout: 45_000 });

const DEMO = {
  teacher: { username: 'demo.teacher', password: 'Teach@Demo#2026' },
  parent: { username: 'demo.parent', password: 'Parent@Demo#2026' },
};
const shot = (page: Page, name: string) => page.screenshot({ path: path.join(OUT, `staff-login-${name}.png`), fullPage: false });

const openStaff = async (page: Page, query = '') => {
  await page.goto(`/login${query}`);
  await page.locator('#login-tab-staff').click();
  await expect(page.locator('#staff-username')).toBeVisible();
};
const submit = async (page: Page, username: string, password: string) => {
  await page.locator('#staff-username').fill(username);
  await page.locator('#staff-password').fill(password);
  await page.getByRole('button', { name: 'Login', exact: true }).click();
};
/** Signs in; an earlier run left the demo account signed in elsewhere, so take over that session (the old 409 flow). */
const signIn = async (page: Page, username: string, password: string, url: RegExp) => {
  await submit(page, username, password);
  const takeOver = page.getByRole('button', { name: 'Sign out there and continue here' });
  await expect(takeOver.or(page.locator('main h1').filter({ hasNotText: 'Login to Ekluvya' }))).toBeVisible({ timeout: 20_000 });
  if (await takeOver.isVisible()) await takeOver.click();
  await page.waitForURL(url);
};
/** Ends the session on the server, so the next run of this file meets no "signed in on another device" step. */
const signOut = (page: Page) =>
  page.evaluate(async () => {
    const t = window.sessionStorage.getItem('token') || window.localStorage.getItem('token');
    await fetch('/api/auth/logout', { method: 'POST', headers: { Authorization: `Bearer ${t}` } });
  });

test.beforeAll(() => fs.mkdirSync(OUT, { recursive: true }));

test('tabs: keyboard, 360 px fit, show/hide password, forgot is neutral', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto('/login');
  const tabs = page.getByRole('tab');
  await expect(tabs).toHaveCount(3);
  // the three tabs fit side by side without horizontal scrolling
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  const boxes = await tabs.evaluateAll((ts) => ts.map((t) => t.getBoundingClientRect()).map((r) => ({ top: Math.round(r.top), right: r.right })));
  expect(new Set(boxes.map((b) => b.top)).size, 'tabs on one row').toBe(1);
  for (const b of boxes) expect(b.right).toBeLessThanOrEqual(360);

  await page.locator('#login-tab-phone').focus();
  await page.keyboard.press('End');
  await expect(page.locator('#login-tab-staff')).toBeFocused();
  await expect(page.locator('#login-tab-staff')).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowRight'); // wraps to the first tab
  await expect(page.locator('#login-tab-phone')).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('#login-tab-staff')).toHaveAttribute('aria-selected', 'true');

  await expect(page.locator('#staff-username')).toHaveAttribute('autocomplete', 'username');
  const pw = page.locator('#staff-password');
  await expect(pw).toHaveAttribute('autocomplete', 'current-password');
  await pw.fill('something');
  await expect(pw).toHaveAttribute('type', 'password');
  await page.getByRole('button', { name: 'Show password' }).click();
  await expect(pw).toHaveAttribute('type', 'text');
  await shot(page, '360-panel');
  await page.getByRole('button', { name: 'Hide password' }).click();
  await expect(pw).toHaveAttribute('type', 'password');

  await page.getByRole('button', { name: 'Forgot password?' }).click();
  await page.locator('#staff-forgot-username').fill('someone.unknown');
  await page.getByRole('button', { name: 'Ask for a reset' }).click();
  await expect(page.getByText(/Request sent\./)).toBeVisible();
  await shot(page, '360-forgot');
});

test('demo teacher lands on /teacher with Class 8-A', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openStaff(page);
  await signIn(page, DEMO.teacher.username, DEMO.teacher.password, /\/teacher(\/|$|\?)/);
  await expect(page.locator('option', { hasText: 'Class 8 · Section A · 12 students' })).toHaveCount(1);
  expect(await page.evaluate(() => window.localStorage.getItem('ek-must-change'))).toBeNull();
  await shot(page, 'teacher-home');
  await signOut(page);
});

test('demo parent honours ?next=', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openStaff(page, '?method=staff&next=%2Fparent%2Fresults');
  await signIn(page, DEMO.parent.username, DEMO.parent.password, /\/parent\/results/);
  await expect(page.getByText(/Aarav/).first()).toBeVisible();
  await shot(page, 'parent-next');
  await signOut(page);
});

test('wrong password: generic message, then a lockout countdown', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openStaff(page, '?method=staff');
  const who = `nobody.e2e${Date.now() % 100000}`;
  for (let i = 0; i < 4; i += 1) {
    await submit(page, who, `Wrong-pass-${i}-x`);
    await expect(page.getByText('Invalid username or password.')).toBeVisible();
  }
  await submit(page, who, 'Wrong-pass-5-x'); // the 5th failure locks the username + IP pair for 15 minutes
  await expect(page.getByText(/Too many attempts\. Try again in \d+ minutes\./)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Login', exact: true })).toBeDisabled();
  await shot(page, 'lockout');
});

test('admin creates a teacher login; first sign-in forces /change-password', async ({ browser }) => {
  const admin = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const token = JSON.parse(fs.readFileSync(TOKENS, 'utf8')).admin as string;
  await admin.addInitScript((t) => window.localStorage.setItem('token', t), token);
  const ap = await admin.newPage();
  await ap.goto('/admin/dashboard/staff');
  await expect(ap.getByRole('heading', { name: 'Teacher and parent accounts' }).first()).toBeVisible();
  await expect(ap.getByRole('row', { name: /demo\.teacher/ })).toContainText('EKL-SAMPLE · Class 8-A');
  await expect(ap.getByRole('row', { name: /demo\.parent/ })).toContainText('2 linked');
  await ap.getByRole('button', { name: 'New login' }).click();
  const username = `e2e.teacher${Date.now() % 100000}`;
  await ap.locator('#sa-firstName').fill('Eetu');
  await ap.locator('#sa-username').fill(username);
  await ap.locator('#sa-schoolCode').fill('EKL-SAMPLE');
  await ap.locator('#sa-classLevel').fill('9');
  await ap.locator('#sa-section').fill('B');
  await ap.getByRole('button', { name: 'Create login' }).click();
  const dialog = ap.getByRole('dialog');
  await expect(dialog.getByText('Temporary password')).toBeVisible();
  const temp = (await dialog.locator('code').innerText()).trim();
  expect(temp.length).toBeGreaterThanOrEqual(10);
  await ap.screenshot({ path: path.join(OUT, 'staff-login-admin-created.png') });
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(ap.getByText(username)).toBeVisible();
  await admin.close();

  const tc = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await tc.newPage();
  await openStaff(page);
  await submit(page, username, temp);
  await page.waitForURL(/\/change-password\?next=/);
  await expect(page.locator('#spw-current')).toBeVisible();
  // other pages send the user back until the password is changed
  await page.goto('/teacher');
  await page.waitForURL(/\/change-password/);
  await page.locator('#spw-current').fill(temp);
  await page.locator('#spw-new').fill('Fresh-Teach-2026!');
  await page.locator('#spw-again').fill('Fresh-Teach-2026!');
  await shot(page, 'forced-change');
  await page.getByRole('button', { name: 'Save and continue' }).click();
  await page.waitForURL(/\/teacher(\/|$|\?)/);
  expect(await page.evaluate(() => window.localStorage.getItem('ek-must-change'))).toBeNull();
  await signOut(page);
  await tc.close();
});
