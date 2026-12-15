import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';

/**
 * Auth family against the LOCAL in-memory backend only (`npm run dev:local` + `npm run dev:local-api`).
 * Fixed OTP 111100 works only for E2E_TEST_USERS (rule T8): 9000000001 = seeded student, 9000000099 = unseeded (sign-up).
 * Screens go to screenshots/batch-b/. Error states that cannot be produced safely (429, network) are routed in the browser.
 */
const OUT = path.resolve(
  import.meta.dirname,
  '../../_archive/docs/old-new-switch/screenshots/batch-b',
);
const OTP = '111100';
const SEEDED = '9000000001';
const NEW_NUMBER = '9000000099';
const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:3000';

test.skip(
  !process.env.E2E_LOCAL_AUTH,
  'set E2E_LOCAL_AUTH=1 with the local in-memory stack running',
);
test.describe.configure({ mode: 'serial' });

const shot = async (page: Page, name: string, theme: 'light' | 'dark' = 'light', width = 1440) => {
  await page.setViewportSize({ width, height: width === 360 ? 780 : 1000 });
  await page.waitForTimeout(250);
  await page.screenshot({
    path: path.join(OUT, `${name}-${theme}-${width}.png`),
    fullPage: width === 360,
  });
};

const openLogin = async (page: Page, theme: 'light' | 'dark' = 'light') => {
  await page.context().addCookies([{ name: 'ek-theme', value: theme, url: BASE }]);
  await page.goto('/login');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
};

const requestOtp = async (page: Page, phone: string) => {
  await page.getByLabel('Mobile number', { exact: true }).fill(phone);
  await page.getByRole('button', { name: 'Get OTP' }).click();
  await expect(page.getByLabel('One-time code')).toBeVisible();
};

test('new number signs up end to end against the old /api/auth/signup', async ({ page }) => {
  await openLogin(page);
  await shot(page, 'auth-login');
  await shot(page, 'auth-login', 'light', 360);
  await requestOtp(page, NEW_NUMBER);
  await page.getByLabel('One-time code').fill(OTP);
  await shot(page, 'auth-otp');
  await page.getByRole('button', { name: /Verify/ }).click();
  await expect(page.getByRole('heading', { name: 'Complete your profile' })).toBeVisible();
  // Validation state first
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('Enter your first name.')).toBeVisible();
  await shot(page, 'auth-signup-errors');
  await page.getByLabel('First name').fill('Test');
  await page.getByLabel('Last name').fill('Learner');
  await page.getByLabel('Email').fill('e2e.signup@example.test');
  await page.getByLabel('Date of birth').fill('2011-06-15');
  await page.getByLabel('Gender').selectOption('female');
  await page.getByLabel('Preparing for (optional)').selectOption('class-10');
  await shot(page, 'auth-signup');
  await shot(page, 'auth-signup', 'light', 360);
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.waitForURL(/\/(home\/courses|profiles)/);
  // The new account is a real session on the old routes.
  const me = await page.evaluate(async () => {
    const r = await fetch('/api/auth/profile', {
      headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
    });
    const j = await r.json();
    return {
      status: r.status,
      phone: j?.user?.phone ?? j?.response?.user?.phone,
      first: j?.user?.first_name ?? j?.response?.user?.first_name,
    };
  });
  expect(me.status).toBe(200);
  expect(String(me.phone)).toContain(NEW_NUMBER);
  expect(me.first).toBe('Test');
});

test('wrong OTP shows the attempts message', async ({ page }) => {
  await openLogin(page, 'dark');
  await requestOtp(page, SEEDED);
  await page.getByLabel('One-time code').fill('000000');
  await page.getByRole('button', { name: /Verify/ }).click();
  await expect(page.getByRole('alert')).toContainText(/Invalid OTP|attempts/i);
  await shot(page, 'auth-wrong-otp', 'dark');
  await shot(page, 'auth-wrong-otp', 'dark', 360);
});

test('rate limit and network errors are designed states', async ({ page }) => {
  await openLogin(page);
  await page.route('**/api/auth/send-otp', (r) =>
    r.fulfill({
      status: 429,
      contentType: 'application/json',
      body: JSON.stringify({
        success: false,
        message: 'Too many attempts. Please try again later.',
      }),
    }),
  );
  await page.getByLabel('Mobile number', { exact: true }).fill(SEEDED);
  await page.getByRole('button', { name: 'Get OTP' }).click();
  await expect(page.getByRole('alert')).toContainText('Too many attempts');
  await shot(page, 'auth-rate-limit');
  await page.unroute('**/api/auth/send-otp');
  await page.route('**/api/auth/send-otp', (r) => r.abort('internetdisconnected'));
  await page.getByRole('button', { name: 'Get OTP' }).click();
  await expect(page.getByRole('alert')).toContainText("You're offline");
  await shot(page, 'auth-network');
});

test('device limit: 409 conflict → sign out there and continue here', async ({ page }) => {
  await openLogin(page);
  let first = true;
  await page.route('**/api/auth/verify-otp', async (r) => {
    const body = r.request().postDataJSON() as { forceLogout?: boolean };
    if (first && !body.forceLogout) {
      first = false;
      return r.fulfill({
        status: 409,
        contentType: 'application/json',
        body: JSON.stringify({
          success: false,
          message: 'Device conflict detected',
          hasConflict: true,
          currentDeviceName: 'Chrome on Android',
          activeDevicesCount: 1,
        }),
      });
    }
    return r.continue();
  });
  await requestOtp(page, SEEDED);
  await page.getByLabel('One-time code').fill(OTP);
  await page.getByRole('button', { name: /Verify/ }).click();
  await expect(page.getByRole('dialog')).toContainText('Chrome on Android');
  await shot(page, 'auth-device-conflict');
  await shot(page, 'auth-device-conflict', 'dark', 360);
  await page.getByRole('button', { name: 'Sign out there and continue here' }).click();
  await page.waitForURL(/\/(home\/courses|profiles)/);
});

test('existing student: role redirect, then the profile picker', async ({ page }) => {
  await openLogin(page);
  await requestOtp(page, SEEDED);
  await page.getByLabel('One-time code').fill(OTP);
  await page.getByRole('button', { name: /Verify/ }).click();
  // The earlier tests left this account signed in on another browser context: the real backend answers 409.
  const conflict = page.getByRole('button', { name: 'Sign out there and continue here' });
  await Promise.race([page.waitForURL(/\/(home\/courses|profiles)/), conflict.waitFor()]);
  if (await conflict.isVisible()) await conflict.click();
  await page.waitForURL(/\/(home\/courses|profiles)/);
  await page.goto('/profiles?next=%2Fhome%2Fcourses');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.waitForLoadState('networkidle');
  await shot(page, 'auth-profiles');
  await shot(page, 'auth-profiles', 'dark', 360);
});
