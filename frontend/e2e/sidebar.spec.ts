import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Audit phase 3: the sidebar, mobile drawer and bottom tab bar for every audience, read from navConfig.ts.
 * LOCAL in-memory stack only (dev:local role tokens). For each of visitor, student, parent, teacher, school admin and
 * admin: no duplicate entry, none of the removed ones, every link opens a real page, five bottom tabs at 360 px,
 * and the drawer has the same menu. Screens go to screenshots/audit/.
 */
const OUT = path.resolve(import.meta.dirname, '../../_archive/docs/old-new-switch/screenshots/audit');
const TOKENS = path.resolve(import.meta.dirname, '../../backend/.local-dev-tokens.json');
test.skip(!process.env.E2E_LOCAL_AUTH, 'set E2E_LOCAL_AUTH=1 with the local in-memory stack running');
test.use({ actionTimeout: 15_000, navigationTimeout: 45_000 });

const REMOVED = ['/app/saved', '/saved', '/notes', '/app/notes', '/learning-path', '/app/learning-path', '/app/continue-watching', '/continue-watching/all', '/brochure'];
const PUBLIC_GROUPS = ['Learn', 'Explore', 'Company', 'Account'];

type Who = { name: string; token?: string; role?: string; groups: string[]; home: string; fourth: string };
const AUDIENCES: Who[] = [
  { name: 'visitor', groups: PUBLIC_GROUPS, home: '/', fourth: '/login?next=%2Fmy-learning' },
  { name: 'student', token: 'student', groups: PUBLIC_GROUPS, home: '/', fourth: '/my-learning' },
  { name: 'parent', token: 'parent', groups: [...PUBLIC_GROUPS, 'parent'], home: '/parent', fourth: '/parent' },
  { name: 'teacher', token: 'teacher', groups: [...PUBLIC_GROUPS, 'teacher'], home: '/teacher', fourth: '/teacher' },
  { name: 'school-admin', token: 'schoolAdmin', groups: [...PUBLIC_GROUPS, 'school admin'], home: '/school-admin', fourth: '/school-admin' },
  { name: 'admin', token: 'admin', groups: [...PUBLIC_GROUPS, 'admin'], home: '/admin/dashboard', fourth: '/admin/dashboard' },
];

const signIn = async (page: Page, key?: string) => {
  if (!key) return;
  const token = JSON.parse(fs.readFileSync(TOKENS, 'utf8'))[key] as string;
  await page.addInitScript((t) => {
    window.localStorage.setItem('token', t);
    window.localStorage.setItem('ek-ml-open', '1'); // My Learning expanded, so its children are checked too
  }, token);
};

const navLinks = (page: Page, label: string) =>
  page.locator(`nav[aria-label="${label}"] a`).evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).getAttribute('href') ?? ''));

for (const who of AUDIENCES) {
  test(`sidebar: ${who.name}`, async ({ page }) => {
    test.setTimeout(240_000);
    fs.mkdirSync(OUT, { recursive: true });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`${new URL(page.url()).pathname}: ${e.message.slice(0, 240)}`));
    await signIn(page, who.token);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(who.home);
    const main = page.locator('nav[aria-label="Main"]');
    await expect(main).toBeVisible();
    // expand every collapsible group (User guides, My Learning) so all links are in the DOM
    for (const btn of await main.locator('button[aria-expanded="false"]').all()) await btn.click();

    const groups = await main.locator('[role="group"]').evaluateAll((gs) => gs.map((g) => g.getAttribute('aria-label') ?? ''));
    expect(groups).toEqual(who.groups);

    const hrefs = await navLinks(page, 'Main');
    expect(hrefs.length).toBeGreaterThan(10);
    expect(hrefs.filter((h, i) => hrefs.indexOf(h) !== i), 'duplicate links').toEqual([]);
    for (const gone of REMOVED) expect(hrefs, `removed entry ${gone}`).not.toContain(gone);
    if (who.name === 'student') {
      for (const to of ['/my-learning', '/my-learning/list', '/my-learning/planner', '/my-learning/badges', '/my-learning/groups', '/my-learning/live', '/reports'])
        expect(hrefs).toContain(to);
    } else {
      expect(hrefs.filter((h) => h.startsWith('/my-learning/'))).toEqual([]);
    }
    await page.screenshot({ path: path.join(OUT, `sidebar-${who.name}-1440.png`) });

    // every entry opens a real page (no 404, no redirect loop)
    for (const href of hrefs) {
      const res = await page.goto(href);
      expect(res?.status(), href).toBeLessThan(400);
      await expect(page.getByText('We couldn’t find that page'), href).toHaveCount(0);
    }

    // phones: five bottom tabs and the same menu in the drawer
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto(who.home);
    // the signed-in tab set appears after hydration (the server renders the visitor's)
    await expect.poll(() => navLinks(page, 'Quick links')).toEqual(['/', '/home/courses', '/quiz', who.fourth, '/profile']);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), 'overflow @360').toBeLessThanOrEqual(0);
    await page.screenshot({ path: path.join(OUT, `tabbar-${who.name}-360.png`) });
    await page.getByRole('button', { name: 'Open menu' }).click();
    const drawer = page.locator('nav[aria-label="Menu"]');
    await expect(drawer).toBeVisible();
    const drawerGroups = await drawer.locator('[role="group"]').evaluateAll((gs) => gs.map((g) => g.getAttribute('aria-label') ?? ''));
    expect(drawerGroups).toEqual(who.groups);
    await page.screenshot({ path: path.join(OUT, `drawer-${who.name}-360.png`) });

    expect(errors.filter((e) => !/#419|renderToString|WebSocket closed without opened/.test(e))).toEqual([]);
  });
}

test('removed entries keep their routes alive (student)', async ({ page }) => {
  await signIn(page, 'student');
  await page.goto('/notes');
  await expect(page).toHaveURL(/\/my-learning\/list\?tab=notes$/);
  await page.goto('/saved');
  await expect(page).toHaveURL(/\/my-learning\/list$/);
  await page.goto('/learning-path');
  await expect(page).toHaveURL(/\/app\/learning-path$/);
  await page.goto('/continue-watching/all');
  await expect(page).toHaveURL(/\/app\/continue-watching$/);
  await page.goto('/my-learning');
  await expect(page.locator('main a[href="/continue-watching/all"]').first()).toBeVisible();
  await page.goto('/my-learning/planner');
  await expect(page.locator('main a[href="/app/learning-path"]').first()).toBeVisible();
  await page.goto('/home/courses');
  await expect(page.locator('main a[href="/app/learning-path"]').first()).toBeVisible();
});
