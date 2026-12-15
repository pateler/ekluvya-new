import { expect, test } from '@playwright/test';
import { OUT, realErrors, shots, signIn } from './my-learning.helpers';

/**
 * Study planner on the LOCAL in-memory stack only (dev:local seeds "Half-yearly exams" for student 9000000001).
 * List → plan view (Today, week strip, mark done) → player bar (?plan=&session=) → wizard (draft restore, fixes
 * with effects, create → unsaved → save). Screens go to screenshots/my-learning/.
 */
test.skip(!process.env.E2E_LOCAL_AUTH, 'set E2E_LOCAL_AUTH=1 with the local in-memory stack running');
test.describe.configure({ mode: 'serial' });
test.use({ actionTimeout: 15_000, navigationTimeout: 30_000 });

const errors: string[] = [];
const istPlus = (n: number) => {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  return new Date(Date.parse(`${today}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
};

test('plans list and plan view: counts, week strip, mark done, player bar', async ({ page }) => {
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  await signIn(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/my-learning/planner');
  await expect(page.getByRole('heading', { level: 1, name: 'Study Planner' })).toBeVisible();
  const card = page.getByRole('listitem').filter({ has: page.getByRole('link', { name: 'Half-yearly exams' }) });
  await expect(card.getByText('Primary')).toBeVisible();
  await expect(card.getByText(/\d+ of \d+ done/)).toBeVisible();
  await shots(page, 'planner-list');

  // actions menu: keyboard, Esc returns focus
  const menuBtn = card.getByRole('button', { name: /Plan actions/ });
  await menuBtn.click();
  await expect(page.getByRole('menuitem', { name: 'Edit plan' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toBeHidden();
  await expect(menuBtn).toBeFocused();

  await card.getByRole('link', { name: 'Half-yearly exams' }).click();
  await expect(page).toHaveURL(/\/my-learning\/planner\/[a-f0-9]{24}$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Half-yearly exams' })).toBeVisible();
  const sessionsLine = page.getByText(/^\d+ of \d+ sessions done$/);
  await expect(sessionsLine).toBeVisible();
  const today = page.getByRole('region', { name: /^Today/ });
  await expect(today.getByRole('listitem').first()).toBeVisible();
  await shots(page, 'planner-view');

  // week strip: next week via URL; mark an open non-video item done there; counts move by one
  await page.getByRole('button', { name: 'Next week' }).click();
  await expect(page).toHaveURL(/week=\d{4}-\d{2}-\d{2}/);
  const week = page.getByRole('region', { name: /^Week of/ });
  const days = week.getByRole('list').first().getByRole('button');
  await days.first().click();
  await expect(days.first()).toHaveAttribute('aria-pressed', 'true');
  await expect(page).toHaveURL(/day=\d{4}-\d{2}-\d{2}/);
  const itemsLine = page.getByText(/^\d+ of \d+ done$/).first();
  const before = Number((await itemsLine.innerText()).split(' ')[0]);
  await week.getByRole('button', { name: /Mark “(Flashcards|Practice test)” done/ }).first().click();
  await expect(page.getByText('Marked as done')).toBeVisible();
  await expect(itemsLine).toHaveText(new RegExp(`^${before + 1} of \\d+ done$`));
  await page.getByRole('button', { name: 'This week' }).click();
  await expect(page).not.toHaveURL(/week=/);

  // Start → player with ?plan=&session= and the session bar
  await page.goto(page.url().split('?')[0]);
  const watch = today.getByRole('link', { name: 'Watch' }).first();
  const href = await watch.getAttribute('href');
  expect(href).toMatch(/\/watch\/\d+\/[a-f0-9]{24}\?plan=[a-f0-9]{24}&session=\d{8}-\d+$/);
  await watch.click();
  await expect(page).toHaveURL(/\/app\/watch\/v\/[a-f0-9]{24}\?plan=[a-f0-9]{24}&session=\d{8}-\d+/);
  const bar = page.getByRole('complementary', { name: 'Study plan' });
  await expect(bar).toBeVisible();
  await expect(bar.getByText(/item \d+ of \d+/)).toBeVisible();
  await page.screenshot({ path: `${OUT}/planner-player-bar-light-1440.png` });
  await bar.getByRole('link', { name: 'Back to plan' }).click();
  await expect(page).toHaveURL(/\/my-learning\/planner\/[a-f0-9]{24}\?week=/);
});

test('wizard: draft survives reload, fixes show effects first, create → unsaved → save', async ({ page }) => {
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  await signIn(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/my-learning/planner/new');
  await expect(page.getByRole('heading', { level: 1, name: 'New study plan' })).toBeVisible();
  const next = page.getByRole('button', { name: 'Next', exact: true });
  await expect(next).toBeDisabled();
  await page.getByRole('radio', { name: 'IIT JEE Foundation' }).check();
  await page.getByRole('radio', { name: /^8/ }).check({ force: true });
  await expect(page.getByRole('complementary', { name: 'Your plan so far' })).toContainText('IIT JEE Foundation · Class 8');
  await shots(page, 'planner-wizard-step1', [1440, 360]);
  await next.click();

  // step 2: choose chapters, then reload: the draft is kept
  await page.getByRole('radio', { name: /Choose chapters/ }).check();
  await page.getByRole('button', { name: 'Select all in Maths' }).or(page.getByRole('button', { name: /Select all in Math/ })).first().click();
  await expect(page.getByText(/About .* of work across \d+ chapters/)).toBeVisible();
  await page.reload();
  await expect(page.getByText('We kept your unfinished plan from earlier.')).toBeVisible();
  await expect(page.getByRole('radio', { name: /Choose chapters/ })).toBeChecked();
  await next.click();

  // step 3: a too-short window so it does not fit
  await page.getByLabel('Exam date').fill(istPlus(3));
  for (let i = 0; i < 2; i += 1) await page.getByRole('button', { name: 'Less time' }).click();
  await expect(page.getByRole('group', { name: 'Study time a day' }).getByText('0.5 h a day')).toBeVisible();
  await next.click();

  // step 4: status + fixes with their effect, before applying
  await expect(page.getByText('Not enough time').first()).toBeVisible();
  const fixes = page.getByRole('heading', { name: 'Ways to make it fit' });
  await expect(fixes).toBeVisible();
  const moveFix = page.getByRole('listitem').filter({ hasText: /Plan for an exam on/ });
  await expect(moveFix.getByText(/Then \d+ days left · (On track|Tight)/)).toBeVisible();
  await shots(page, 'planner-wizard-review', [1440, 768, 360]);
  await moveFix.getByRole('button', { name: /Use this/ }).click();
  await expect(page.getByText(/Plan status: (On track|Tight)/)).toBeAttached();
  await expect(page.getByRole('complementary', { name: 'Your plan so far' }).getByText(/On track|Tight/).first()).toBeVisible();

  await page.getByLabel('Plan name (optional)').fill('Unit test week');
  await page.getByRole('button', { name: 'Create plan' }).click();
  await expect(page).toHaveURL(/\/my-learning\/planner\/[a-f0-9]{24}$/);
  await expect(page.getByRole('heading', { name: 'This plan is not saved yet' })).toBeVisible();
  await shots(page, 'planner-view-unsaved', [1440, 360]);
  // a taken name is refused inline, then a fresh one saves
  await page.getByLabel('Plan name').fill('Half-yearly exams');
  await page.getByRole('button', { name: 'Save plan' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'You already have a plan with this name.' })).toBeVisible();
  await page.getByLabel('Plan name').fill('Unit test week');
  await page.getByRole('button', { name: 'Save plan' }).click();
  await expect(page.getByText('Plan saved')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'This plan is not saved yet' })).toBeHidden();

  // clean up so reruns start from the seed: delete the plan made here
  await page.getByRole('button', { name: 'Plan actions' }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page).toHaveURL(/\/my-learning\/planner$/);
  expect(realErrors(errors)).toEqual([]);
});
