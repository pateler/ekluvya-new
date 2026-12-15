// Every redirect source (LEGACY_REDIRECTS + PATTERN_REDIRECTS, the single table the server 301s and the client router
// both read) must land on a real page in one hop: the target is not itself redirected (no chain, no loop), the SSR
// route check knows it, and it does not render the not-found page.
import fs from 'node:fs';
import { afterAll, describe, expect, it } from 'vitest';
import { LEGACY_REDIRECTS, PATTERN_REDIRECTS, resolveLegacyRedirect } from '@/shared/constants';
import { render } from '@/entry-server';
import { CLIENT_REDIRECTS } from './paths';

const sample = (pattern: string) => pattern.replace(/:\w+/g, 'sample');
const sources = [...Object.keys(LEGACY_REDIRECTS), ...PATTERN_REDIRECTS.map((r) => r.from)];
const rows: string[] = [];

describe('redirect targets render a real page', () => {
  for (const from of sources) {
    it(from, () => {
      const url = sample(from);
      const target = resolveLegacyRedirect(url);
      expect(target, 'source resolves').toBeTruthy();
      const path = (target as string).split(/[?#]/)[0] || '/';
      expect(resolveLegacyRedirect(path), `${path} is redirected again`).toBeUndefined();
      const out = render(path); // the fragment never reaches the server
      expect(out.isNotFound, `${path} is not a known route`).toBe(false);
      expect(out.html).not.toContain('We couldn’t find that page');
      rows.push(`| ${from} | ${target} | 200 (${out.html.length} B html) |`);
    });
  }
  it('every server pattern redirect is also a client redirect (except pages served here)', () => {
    const client = new Set(CLIENT_REDIRECTS.map((r) => r.from));
    expect(PATTERN_REDIRECTS.filter((r) => !client.has(r.from)).map((r) => r.from)).toEqual(['/reports']);
  });
});

afterAll(() => {
  // PRINT_REDIRECTS=<file> writes the table (audit report).
  if (process.env.PRINT_REDIRECTS) fs.writeFileSync(process.env.PRINT_REDIRECTS, ['| source | target | target status |', '|---|---|---|', ...rows].join('\n') + '\n');
});
