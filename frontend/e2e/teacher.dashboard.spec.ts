import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Teacher dashboard on the LOCAL in-memory stack only (seeded sample classes, rule T8 test OTP):
 * sign in → switch class → filter, sort and export → student and back → doubt → quick check →
 * live session → notes (local mock storage) → feedback. Screens go to screenshots/teacher/.
 * Run on a freshly started dev:local (it writes to the in-memory data).
 */
const OUT = path.resolve(import.meta.dirname, '../../_archive/docs/old-new-switch/screenshots/teacher');
const TOKENS = path.resolve(import.meta.dirname, '../../backend/.local-dev-tokens.json');
test.skip(!process.env.E2E_LOCAL_AUTH, 'set E2E_LOCAL_AUTH=1 with the local in-memory stack running');
test.describe.configure({ mode: 'serial' });
test.use({ actionTimeout: 15_000, navigationTimeout: 30_000 });

const errors: string[] = [];
const token = (key: string) => JSON.parse(fs.readFileSync(TOKENS, 'utf8'))[key] as string;

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const shots = async (page: Page, name: string) => {
  await page.waitForLoadState('networkidle');
  for (const theme of ['light', 'dark'] as const) {
    for (const width of [1440, 768, 360]) {
      await page.setViewportSize({ width, height: width === 360 ? 780 : 1000 });
      await page.evaluate((t) => {
        document.documentElement.dataset.theme = t;
        document.documentElement.classList.toggle('dark', t === 'dark');
        window.scrollTo(0, 0);
      }, theme);
      await page.waitForTimeout(250);
      expect(await overflow(page), `${name} overflow @${width}`).toBeLessThanOrEqual(0);
      await page.screenshot({ path: path.join(OUT, `${name}-${theme}-${width}.png`), fullPage: true });
    }
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.evaluate(() => {
    document.documentElement.dataset.theme = 'light';
    document.documentElement.classList.remove('dark');
  });
};

test('teacher signs in and uses every section', async ({ page }) => {
  test.setTimeout(420_000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  await page.setViewportSize({ width: 1440, height: 1000 });
  // The server's fixed test code is for student accounts only (T8), so the two OTP calls are answered here
  // with the locally seeded teacher's token. The screen and the request bodies are still the real ones.
  const sent: Record<string, unknown>[] = [];
  await page.route('**/api/auth/send-otp', (route) => {
    sent.push(route.request().postDataJSON());
    return route.fulfill({ json: { success: true } });
  });
  await page.route('**/api/auth/verify-otp', (route) => {
    sent.push(route.request().postDataJSON());
    return route.fulfill({ json: { success: true, token: token('teacherDemo'), user: { _id: '00000000000000000007e0001', first_name: 'Anita', role: 'teacher' } } });
  });
  await page.goto('/login');
  await page.getByRole('link', { name: 'Sign in as a teacher' }).click();
  await page.getByLabel('Mobile number', { exact: true }).fill('9000000013');
  await page.getByRole('button', { name: 'Get OTP' }).click();
  await page.getByLabel('One-time code').fill('111100');
  await page.getByRole('button', { name: /Verify/ }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'));
  expect(sent.map((body) => body.role)).toEqual(['teacher', 'teacher']);

  // Class overview: sample class, stat cards, class switch.
  await page.goto('/teacher');
  await expect(page.getByRole('heading', { level: 1, name: 'Class overview' })).toBeVisible();
  await expect(page.getByText('Demo data')).toBeVisible();
  const table = page.getByRole('table', { name: 'Students' });
  await expect(table.getByRole('row')).toHaveCount(13);
  await expect(table.getByRole('row').nth(1)).toContainText('Meera P');
  const klass = page.getByRole('combobox', { name: 'Class', exact: true });
  await klass.selectOption({ label: 'Class 8 · Section B · 5 students' });
  await expect(table.getByRole('row')).toHaveCount(6);
  await klass.selectOption({ label: 'Class 8 · Section A · 12 students' });
  await expect(page.getByRole('heading', { name: 'AI analysis of the class' })).toBeVisible();
  await expect(page.getByText('AI-generated summary. Please verify before acting.')).toBeVisible();
  await shots(page, 'overview');

  // Filter, sort, export.
  await page.getByLabel('Status', { exact: true }).selectOption('attention');
  await expect(table.getByRole('row')).toHaveCount(4);
  await table.getByRole('button', { name: 'Name' }).click();
  await expect(page).toHaveURL(/status=attention.*sort=name\.asc|sort=name\.asc.*status=attention/);
  await expect(table.getByRole('row').nth(1)).toContainText('Ishaan T');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export CSV' }).click()]);
  expect(download.suggestedFilename()).toMatch(/^class-8-A-\d{4}-\d{2}-\d{2}\.csv$/);
  const csv = fs.readFileSync((await download.path())!, 'utf8');
  expect(csv.charCodeAt(0)).toBe(0xfeff);
  expect(csv.split('\r\n')).toHaveLength(4);
  expect(csv).toContain('Ishaan T');
  expect(csv).not.toContain('Meera P');

  // Open a student and return with the filters intact.
  await table.getByRole('link', { name: 'Open Ishaan T' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Ishaan T' })).toBeVisible();
  await page.getByRole('link', { name: 'Back to the class' }).click();
  await expect(page).toHaveURL(/status=attention/);
  await expect(table.getByRole('row')).toHaveCount(4);
  await page.getByLabel('Status', { exact: true }).selectOption('');
  await table.getByRole('link', { name: 'Open Ananya S' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Ananya S' })).toBeVisible();
  await expect(page.getByText(/student 90% · class/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'AI analysis of this student' })).toBeVisible();
  await expect(page.getByText(/test score slipped from 93% to 86%/)).toBeVisible();
  await shots(page, 'student');

  // Doubts: verify a classmate's answer, then answer an open one.
  await page.goto('/teacher/doubts');
  await page.getByRole('button', { name: /Why does the sign change/ }).click();
  await page.getByRole('button', { name: 'Mark as verified answer' }).click();
  await expect(page.getByText('Teacher verified')).toBeVisible();
  await page.getByRole('button', { name: /Pressure and area/ }).click();
  await expect(page.getByRole('heading', { name: 'Pressure and area' })).toBeVisible();
  await page.getByLabel('Your answer').fill('A sharp edge has a smaller area, so the same force gives more pressure.');
  await page.getByRole('button', { name: 'Post answer' }).click();
  await expect(page.getByRole('list', { name: 'Answers' })).toContainText('smaller area');
  await shots(page, 'doubts');

  // Quick check: create and preview.
  await page.goto('/teacher/checks');
  await page.getByLabel('Question', { exact: true }).fill('Solve: x + 5 = 12. What is x?');
  await page.getByLabel('Option 1', { exact: true }).fill('7');
  await page.getByLabel('Option 2', { exact: true }).fill('17');
  await page.getByLabel('Explanation', { exact: true }).fill('Take 5 from both sides.');
  const preview = page.getByRole('region', { name: 'Student preview' });
  await preview.getByRole('radio', { name: '7', exact: true }).click();
  await preview.getByRole('button', { name: /Submit|Check/ }).click();
  await expect(preview.getByRole('status')).toBeVisible();
  await page.getByRole('button', { name: 'Create quick check' }).click();
  await expect(page.getByRole('region', { name: 'Your quick checks' }).getByText('Solve: x + 5 = 12. What is x?')).toBeVisible();
  await shots(page, 'checks');

  // Live session.
  await page.goto('/teacher/live');
  await page.getByLabel('Title', { exact: true }).fill('Friction revision');
  const when = new Date(Date.now() + 3 * 86400_000).toISOString().slice(0, 10);
  await page.getByLabel('Date and time (India, IST)').fill(`${when}T18:00`);
  await page.getByLabel('Join link', { exact: true }).fill('https://meet.example.com/friction');
  await page.getByRole('button', { name: 'Schedule', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Upcoming' }).getByText('Friction revision')).toBeVisible();
  await shots(page, 'live');

  // Notes into local mock storage.
  await page.goto('/teacher/resources');
  await page.getByLabel('Title', { exact: true }).fill('Linear Equations summary');
  await page.getByLabel('PDF file', { exact: true }).setInputFiles({ name: 'summary.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 sample') });
  await page.getByRole('button', { name: 'Upload', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Notes for your chapters' }).getByText('Linear Equations summary')).toBeVisible();
  await shots(page, 'resources');

  await page.goto('/teacher/feedback');
  await expect(page.getByText('4 of 5').first()).toBeVisible();
  await expect(page.getByText('The worked examples made it clear.')).toBeVisible();
  await shots(page, 'feedback');

  // Tabs follow the address and the keyboard; the old notes address moves to resources.
  await page.getByRole('tab', { name: 'Feedback' }).press('Home');
  await expect(page).toHaveURL(/\/teacher$/);
  await expect(page.getByRole('tab', { name: 'Class overview' })).toBeFocused();
  await page.goto('/teacher/notes');
  await expect(page).toHaveURL(/\/teacher\/resources/);

  // Hindi at 360px without horizontal scrolling; stacked cards replace the table.
  await page.goto('/teacher');
  await page.getByRole('button', { name: 'हिन्दी' }).click();
  await expect(page.getByRole('tab', { name: 'कक्षा सारांश' })).toBeVisible();
  await page.setViewportSize({ width: 360, height: 780 });
  await expect(page.getByRole('list', { name: 'विद्यार्थी' })).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);

  expect(errors.filter((e) => !e.includes('#419')), errors.join('\n')).toEqual([]);
});

test('a signed-in parent gets a 403 screen', async ({ page, context }) => {
  await context.addInitScript((t) => window.localStorage.setItem('token', t), token('parentDemo'));
  await page.goto('/teacher');
  await expect(page.getByRole('heading', { name: 'You do not have access' })).toBeVisible();
  await expect(page.getByText('Class average')).toHaveCount(0);
});
