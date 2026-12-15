// Every route renders inside AppFrame: exactly one header, one "Main" nav, one footer and one main.
import { describe, expect, it } from 'vitest';
import { prerenderToNodeStream } from 'react-dom/static';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HelmetProvider } from 'react-helmet-async';
import { StaticRouter } from 'react-router';
import { App } from '@/App';
import { KNOWN_PATTERNS } from './paths';

const sample = (pattern: string) => pattern.replace(/:\w+/g, 'sample').replace(/\/\*$/, '/sample');
const count = (html: string, re: RegExp) => (html.match(re) ?? []).length;

async function renderRoute(url: string): Promise<string> {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  qc.setQueryData(['me'], { id: 'u1', name: 'Admin', role: 'admin', language: 'en', xp: 0, streakDays: 0 });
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

describe('one common frame on every route', () => {
  // plus the not-found page and the dev-only showcase
  for (const pattern of [...KNOWN_PATTERNS, '/no-such-page', '/app/no-such-page']) {
    it(pattern, async () => {
      const html = await renderRoute(sample(pattern));
      expect(count(html, /<header[\s>]/g), '<header>').toBe(1);
      expect(count(html, /<nav aria-label="Main"/g), '<nav aria-label="Main">').toBe(1);
      expect(count(html, /<footer[\s>]/g), '<footer>').toBe(1);
      expect(count(html, /<main[\s>]/g), '<main>').toBe(1);
      // the dev-only showcase renders type-scale samples
      if (pattern !== '/design-system') expect(count(html, /<h1[\s>]/g), 'at most one <h1>').toBeLessThanOrEqual(1);
      expect(html).toContain('data-logo="horizontal"');
      expect(html).toContain('data-testid="theme-toggle"');
      expect(html).not.toMatch(/Start (7-Day )?Free Trial/);
    }, 20_000);
  }
});
