import { expect, test } from '@playwright/test';

// Seeded by backend `npm run seed:dev`: demo student 9000000001, free first episode of "Mathematical Tools" (Ekluvya).
const STUDENT_PHONE = '9000000001';
const MOCK_OTP = '123456'; // backend SMS_MODE=mock
const FREE_EPISODE = '000000000000000000ca0800';

test('public home renders on the server with one h1', async ({ request }) => {
  const res = await request.get('/');
  expect(res.status()).toBe(200);
  const html = await res.text();
  expect(html.match(/<h1[\s>]/g)?.length).toBe(1);
});

test('student: login → /app → watch a free lesson', async ({ page }) => {
  await page.goto('/login');
  await page.locator('#auth-phone').fill(STUDENT_PHONE);
  await page.locator('#auth-phone').press('Enter');
  await page.locator('#auth-otp').fill(MOCK_OTP);
  await page.locator('#auth-otp').press('Enter');
  await page.waitForURL(/\/(app|onboarding)/);

  await page.goto('/app');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  await page.goto(`/app/watch/v/${FREE_EPISODE}`);
  await expect(page.getByRole('heading', { name: /Introduction to Mathematical Tools/ })).toBeVisible();
  await expect(page.locator('video')).toHaveCount(1);
});
