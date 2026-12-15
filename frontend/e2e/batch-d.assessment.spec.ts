import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Diagnostic assessment on the LOCAL in-memory stack only. The test partner (Onesaz) is external, so
 * sync-student and the embedded page are stubbed; save, report and analysis use the local backend.
 */
const OUT = path.resolve(import.meta.dirname, '../../_archive/docs/old-new-switch/screenshots/batch-d');
const TOKENS = path.resolve(import.meta.dirname, '../../backend/.local-dev-tokens.json');
test.skip(!process.env.E2E_LOCAL_AUTH, 'set E2E_LOCAL_AUTH=1 with the local in-memory stack running');

const token = () => JSON.parse(fs.readFileSync(TOKENS, 'utf8')).student as string;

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

test('header button → exam → setup → embedded test', async ({ context, page }) => {
  await context.addInitScript((t) => window.localStorage.setItem('token', t), token());
  await context.route('**/api/assessment/sync-student', (r) => r.fulfill({ json: { userId: 'partner-user-1' } }));
  await context.route('https://ekluvya.onesaz.com/**', (r) => r.fulfill({ contentType: 'text/html', body: '<p>Partner test (stub)</p>' }));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/home/courses');
  await page.locator('header').getByRole('link', { name: 'Practice tests' }).click();
  await expect(page).toHaveURL(/\/landing$/);
  await shots(page, 'assessment-landing');
  await page.getByRole('button', { name: /^Foundation/ }).click();
  await expect(page).toHaveURL(/\/setup$/);
  await expect(page.getByText('Taking the test as')).toBeVisible();
  await shots(page, 'assessment-setup');
  await page.getByRole('button', { name: 'Start test' }).click();
  await expect(page).toHaveURL(/\/practice$/);
  await expect(page.frameLocator('iframe[title="Practice test"]').getByText('Partner test (stub)')).toBeVisible();
  await shots(page, 'assessment-practice');
});

test('guest setup validates, report and analysis render', async ({ page, request }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/landing');
  await page.getByRole('button', { name: /^NEET UG/ }).click();
  await page.getByRole('button', { name: 'Start test' }).click();
  await expect(page.getByRole('alert')).toContainText('Enter your name');
  await shots(page, 'assessment-setup-guest');

  const answer = (qi: number, ok: boolean) => ({ qi, question: `Sample question ${qi + 1}`, options: ['A', 'B', 'C', 'D'], subject: 'Physics', chapter: 'Kinematics', difficulty: 'medium', selected: ok ? 0 : 1, correct: 0, isCorrect: ok, skipped: false, timeSec: 20 });
  const saved = await request.post('/api/assessment/save', {
    headers: { Authorization: `Bearer ${token()}`, Origin: new URL(page.url()).origin },
    data: { exam: 'NEET', userName: 'Ananya Demo', userClass: '11', subjects: ['Physics'], answers: [answer(0, true), answer(1, false)], level: 50, durationSec: 40, userId: null, status: 'completed' },
  });
  const body = await saved.json();
  expect(body.id, JSON.stringify(body)).toBeTruthy();
  await page.addInitScript((t) => window.localStorage.setItem('token', t), token());
  await page.goto(`/report/${body.id}`);
  await expect(page.getByRole('heading', { name: 'Subject breakdown' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Assessment analysis' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  console.log('analysis:', (await page.locator('#rp-ai-section').innerText()).replace(/\s+/g, ' ').slice(0, 160));
  await shots(page, 'assessment-report');
  await page.goto('/test');
  await expect(page).toHaveURL(/\/setup$/);
});
