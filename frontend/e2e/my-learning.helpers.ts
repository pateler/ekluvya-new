import { expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

/** Shared by the My Learning specs (LOCAL in-memory stack only: dev:local seed, student 9000000001). */
export const OUT = path.resolve(import.meta.dirname, '../../_archive/docs/old-new-switch/screenshots/my-learning');
const TOKENS = path.resolve(import.meta.dirname, '../../backend/.local-dev-tokens.json');

export const signIn = async (page: Page) => {
  const token = JSON.parse(fs.readFileSync(TOKENS, 'utf8')).student as string;
  await page.addInitScript((t) => {
    window.sessionStorage.setItem('token', t);
    if (!window.sessionStorage.getItem('ml-e2e')) {
      window.sessionStorage.setItem('ml-e2e', '1');
      window.localStorage.removeItem('ek-ml-open');
    }
  }, token);
};

export const shots = async (page: Page, name: string, widths = [1440, 768, 360]) => {
  for (const theme of ['light', 'dark'] as const) {
    for (const width of widths) {
      await page.setViewportSize({ width, height: width === 360 ? 780 : 1000 });
      await page.evaluate((t) => {
        document.documentElement.dataset.theme = t;
        document.documentElement.classList.toggle('dark', t === 'dark');
      }, theme);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(300);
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


/** Dev-only noise that is not a page bug (see IMPROVEMENTS.md known issues). */
export const realErrors = (errors: string[]) => errors.filter((e) => !/#419|renderToString|WebSocket closed without opened/.test(e));
