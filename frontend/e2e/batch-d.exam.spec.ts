import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

/** Exam flow on the LOCAL in-memory stack only: start → answer → result → review. */
const OUT = path.resolve(import.meta.dirname, '../../_archive/docs/old-new-switch/screenshots/batch-d');
const TOKENS = path.resolve(import.meta.dirname, '../../backend/.local-dev-tokens.json');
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

test('exam: start → answer → result → review, old URLs', async ({ page }) => {
  // The question bank lives on external S3, which the local stack blocks: stub that one GET.
  await page.route('**/api/exam/questions/**', (route) =>
    route.fulfill({
      json: [1, 2, 3].map((n) => ({ id: `q${n}`, question: `Sample question ${n}: 2 + ${n} = ?`, options: ['1', String(2 + n), '9', '0'], correctIndex: 1, explanation: 'Add the two numbers.' })),
    }),
  );
  await page.goto('/app/exam');
  await expect(page).toHaveURL(/\/exam$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await shots(page, 'exam');
  await page.getByRole('button', { name: /begin|start/i }).click();
  await expect(page).toHaveURL(/\/exam\/question$/);
  await page.getByRole('radio').first().click();
  await shots(page, 'exam-question');
  const saved = page.waitForResponse((r) => r.url().includes('/api/exam/results'));
  await page.getByRole('button', { name: /finish|submit/i }).last().click();
  await expect(page).toHaveURL(/\/exam\/result$/);
  expect((await saved).status()).toBeLessThan(300);
  await shots(page, 'exam-result');
  await page.getByRole('button', { name: /review/i }).click();
  await expect(page).toHaveURL(/\/exam\/review$/);
  await shots(page, 'exam-review');
});
