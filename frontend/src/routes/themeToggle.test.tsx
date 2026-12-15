// Every known route renders inside a layout whose header carries the ThemeToggle (check:theme).
import { describe, expect, it } from 'vitest';
import { prerenderToNodeStream } from 'react-dom/static';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HelmetProvider } from 'react-helmet-async';
import { StaticRouter } from 'react-router';
import { App } from '@/App';
import { KNOWN_PATTERNS } from './paths';

const sample = (pattern: string) => pattern.replace(/:\w+/g, 'sample').replace(/\/\*$/, '/sample');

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

describe('ThemeToggle and the real logo in every layout', () => {
  for (const pattern of KNOWN_PATTERNS) {
    it(pattern, async () => {
      const html = await renderRoute(sample(pattern));
      // A route that only redirects (<Navigate>) renders no markup; its destination is checked on its own.
      const redirectOnly = !/<[a-z]/i.test(html.replace(/<!--.*?-->/g, ''));
      if (!redirectOnly) {
        expect(html, `no theme toggle on ${pattern}`).toContain('data-testid="theme-toggle"');
        expect(html, `no Ekluvya logo on ${pattern}`).toContain('data-logo=');
      }
    }, 20_000);
  }
});
