// Audit phase 4: the teacher/parent username login. /login has three keyboard tabs (phone, admission, parent/teacher),
// ?method=staff opens the new one, the panel carries the password-manager hints, and the staff flags drive the forced
// password change.
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { prerenderToNodeStream } from 'react-dom/static';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HelmetProvider } from 'react-helmet-async';
import { StaticRouter } from 'react-router';
import { App } from '@/App';
import { clearStaffFlags, isStaffLogin, markStaffLogin, needsPasswordChange, passwordChanged } from '@/auth/staffSession';

async function render(url: string): Promise<string> {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { prelude } = await prerenderToNodeStream(
    <HelmetProvider>
      <QueryClientProvider client={qc}>
        <StaticRouter location={url}>
          <App />
        </StaticRouter>
      </QueryClientProvider>
    </HelmetProvider>,
  );
  let html = '';
  for await (const chunk of prelude) html += chunk.toString();
  return html;
}
const count = (html: string, re: RegExp) => (html.match(re) ?? []).length;

describe('/login methods', () => {
  it('has three tabs, the phone tab selected by default', async () => {
    const html = await render('/login');
    expect(count(html, /role="tab"/g)).toBe(3);
    for (const k of ['phone', 'admission', 'staff']) expect(html).toContain(`id="login-tab-${k}"`);
    expect(html).toMatch(/id="login-tab-phone"[^>]*aria-selected="true"|aria-selected="true"[^>]*id="login-tab-phone"/);
    expect(html).toContain('Parent / Teacher');
    expect(html).not.toMatch(/Start Free Trial/i);
  });

  it('?method=staff opens the username + password panel', async () => {
    const html = await render('/login?method=staff');
    expect(html).toMatch(/id="login-tab-staff"[^>]*aria-selected="true"|aria-selected="true"[^>]*id="login-tab-staff"/);
    expect(html).toMatch(/autocomplete="username"/i);
    expect(html).toMatch(/autocomplete="current-password"/i);
    expect(html).toMatch(/type="password"/);
    expect(html).toMatch(/aria-pressed="false"/); // show / hide password
    expect(count(html, /<h1[\s>]/g)).toBeLessThanOrEqual(1);
  });
});

describe('staff session flags', () => {
  const store = new Map<string, string>();
  const g = globalThis as unknown as { window?: unknown };
  const had = 'window' in g;
  beforeAll(() => {
    if (!had)
      g.window = {
        localStorage: {
          getItem: (k: string) => store.get(k) ?? null,
          setItem: (k: string, v: string) => void store.set(k, v),
          removeItem: (k: string) => void store.delete(k),
        },
      };
  });
  afterAll(() => {
    if (!had) delete g.window;
  });
  afterEach(() => clearStaffFlags());

  it('a temporary password forces the change until it is changed', () => {
    markStaffLogin(true);
    expect(isStaffLogin()).toBe(true);
    expect(needsPasswordChange()).toBe(true);
    passwordChanged();
    expect(needsPasswordChange()).toBe(false);
    expect(isStaffLogin()).toBe(true);
  });

  it('a demo or changed password is not forced; logout clears both', () => {
    markStaffLogin(false);
    expect(needsPasswordChange()).toBe(false);
    clearStaffFlags();
    expect(isStaffLogin()).toBe(false);
    if (!had) expect(store.size).toBe(0);
  });
});
