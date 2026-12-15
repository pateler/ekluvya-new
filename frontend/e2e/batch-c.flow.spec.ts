import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Account & billing on the LOCAL in-memory stack only: sign in → subscription → mock payment → status → invoices,
 * profile/settings screens and the payment error states. Screens go to screenshots/batch-c/.
 */
const OUT = path.resolve(import.meta.dirname, '../../_archive/docs/old-new-switch/screenshots/batch-c');
const TOKENS = path.resolve(import.meta.dirname, '../../backend/.local-dev-tokens.json');
test.skip(!process.env.E2E_LOCAL_AUTH, 'set E2E_LOCAL_AUTH=1 with the local in-memory stack running');
test.describe.configure({ mode: 'serial' });

const errors: string[] = [];
test.beforeEach(async ({ page, context }) => {
  const token = JSON.parse(fs.readFileSync(TOKENS, 'utf8')).student as string;
  await context.addInitScript((t) => window.localStorage.setItem('token', t), token);
  page.on('pageerror', (e) => errors.push(`${new URL(page.url()).pathname}: ${e.message.slice(0, 140)}`));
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
  await page.evaluate(() => {
    document.documentElement.dataset.theme = 'light';
    document.documentElement.classList.remove('dark');
  });
};

const open = async (page: Page, url: string, heading: string) => {
  await page.goto(url);
  await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
  await page.waitForLoadState('networkidle');
};

const subscribe = async (page: Page) => {
  await open(page, '/subscription', 'Subscription');
  for (const box of await page.getByRole('checkbox').all()) await box.check();
  await page.getByRole('button', { name: 'Subscribe' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Payment' })).toBeVisible();
  await page.getByRole('button', { name: 'Proceed to pay' }).click();
};

test('subscription → payment: cancelled and failed states', async ({ page }) => {
  await open(page, '/subscription', 'Subscription');
  await expect(page.getByRole('button', { name: 'Subscribe' })).toBeDisabled();
  await page.getByLabel('Coupon code').fill('NOSUCHCODE');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page.getByRole('alert')).toContainText('Invalid coupon');
  await shots(page, 'subscription');
  await subscribe(page);
  await shots(page, 'payment');
  await page.getByRole('button', { name: 'Cancel payment' }).click();
  await expect(page.getByRole('heading', { name: 'Payment cancelled' })).toBeVisible();
  await shots(page, 'status-cancelled');
  await page.getByRole('link', { name: 'Try again' }).click();
  await page.getByRole('button', { name: 'Proceed to pay' }).click();
  await page.getByRole('button', { name: 'Simulate failure' }).click();
  await expect(page.getByRole('heading', { name: 'Payment failed' })).toBeVisible();
  await shots(page, 'status-failed');
});

test('sign in → subscription → mock payment → status → invoices', async ({ page }) => {
  await subscribe(page);
  await page.getByRole('button', { name: 'Pay now' }).click();
  await expect(page.getByRole('heading', { name: 'Payment successful' })).toBeVisible();
  await shots(page, 'status-success');
  const url = new URL(page.url());
  url.searchParams.set('status', 'already');
  await page.goto(url.pathname + url.search);
  await expect(page.getByRole('heading', { name: 'Already paid' })).toBeVisible();
  await shots(page, 'status-already');
  await page.goto('/payment-status?paymentId=pay_unknown');
  await expect(page.getByRole('heading', { name: 'Payment pending' })).toBeVisible();
  await shots(page, 'status-pending');
  await open(page, '/subscription', 'Subscription');
  await expect(page.getByText('You have an active subscription')).toBeVisible();
  await shots(page, 'subscription-active');
  await open(page, '/invoices', 'Invoices');
  await shots(page, 'invoices');
  await page.getByRole('button', { name: 'Receipt' }).first().click();
  await expect(page.getByRole('dialog')).toContainText('Order ID');
  await shots(page, 'receipt');
});

test('subscription is readable signed out and sends to login', async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await open(page, '/subscription', 'Subscription');
  for (const box of await page.getByRole('checkbox').all()) await box.check();
  await page.getByRole('button', { name: 'Subscribe' }).click();
  await expect(page).toHaveURL(/\/login\?redirect=%2Fsubscription/);
  await context.close();
});

test('profile: view and edit', async ({ page }) => {
  await open(page, '/profile', 'Profile');
  await expect(page.getByRole('heading', { name: /^Ananya / })).toBeVisible();
  await shots(page, 'profile');
  await page.getByRole('button', { name: 'Edit profile' }).click();
  await page.getByLabel('Last name').fill('Tester');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('heading', { name: 'Ananya Tester' })).toBeVisible();
});

test('settings: multi-profile add, edit and delete', async ({ page }) => {
  await open(page, '/settings', 'Settings');
  await expect(page.getByRole('heading', { name: 'Profiles' })).toBeVisible();
  await shots(page, 'settings');
  await page.getByRole('button', { name: 'Add profile' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Rohan');
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.getByRole('button', { name: 'Edit Rohan' })).toBeVisible();
  await page.getByRole('button', { name: 'Edit Rohan' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Riya');
  await page.getByRole('button', { name: 'Save profile' }).click();
  await page.getByRole('button', { name: 'Delete Riya' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Edit Riya' })).toHaveCount(0);
});

test('password, account delete and old URLs', async ({ page }) => {
  await open(page, '/change-password', 'Change password');
  await shots(page, 'change-password');
  await open(page, '/account-delete', 'Delete account');
  await shots(page, 'account-delete');
  await page.getByRole('button', { name: 'Delete my account' }).click();
  await expect(page.getByRole('button', { name: 'Delete permanently' })).toBeDisabled();
  await page.goto('/app/settings');
  await expect(page).toHaveURL(/\/settings$/);
  // #419 = renderToString cannot server-render lazy routes (pre-existing, see IMPROVEMENTS.md known issues).
  expect(errors.filter((e) => !e.includes('#419'))).toEqual([]);
});
