import React from 'react';
import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router';
import { HelmetProvider } from 'react-helmet-async';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App } from './App';
import type { SsrPayload } from './types/ssr';
import { themeFromCookie, type ResolvedTheme } from './theme/theme';
import { isKnownPath } from './routes/paths';

export interface RenderResult {
  html: string;
  headTags: string;
  isNotFound: boolean;
  /**
   * Attributes for <html>. Additive: /server can read them to render `<html lang data-theme>` from the
   * `ek-theme` cookie (see docs/frontend-handoff.md BACKEND FOLLOW-UPS); index.html's pre-paint script
   * covers it until then.
   */
  htmlAttributes: { lang: string; 'data-theme'?: ResolvedTheme; class?: string };
}

export interface RenderOptions {
  /** Raw Cookie header of the request (used for ek-theme / ek_lang). */
  cookie?: string;
  theme?: ResolvedTheme;
}

/**
 * React 19 renders <Helmet> tags as real <title>/<meta>/<link> elements and, in renderToString output, puts
 * them before the app markup. They belong in <head>; React re-attaches them there when it hydrates.
 */
const HOISTED_PREFIX =
  /^(?:<title>[\s\S]*?<\/title>|<meta\b[^>]*>|<link\b[^>]*>|<script type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>)+/;

export function splitHoisted(markup: string): { head: string; body: string } {
  const head = markup.match(HOISTED_PREFIX)?.[0] ?? '';
  return { head, body: markup.slice(head.length) };
}

function isKnownRoute(pathname: string, initialData?: Partial<SsrPayload>): boolean {
  if (isKnownPath(pathname)) return true;
  if (pathname.startsWith('/blog/')) {
    const slug = pathname.replace('/blog/', '');
    return Boolean(initialData?.blogs?.some((b) => b.slug === slug));
  }
  return false;
}

export function render(url: string, initialData?: Partial<SsrPayload>, options: RenderOptions = {}): RenderResult {
  const pathname = url.split('?')[0] || '/';
  const queryClient = new QueryClient();

  const markup = renderToString(
    <React.StrictMode>
      <HelmetProvider>
        <QueryClientProvider client={queryClient}>
          <StaticRouter location={url}>
            <App initialData={initialData} />
          </StaticRouter>
        </QueryClientProvider>
      </HelmetProvider>
    </React.StrictMode>,
  );

  const { head: headTags, body: html } = splitHoisted(markup);

  const theme = options.theme ?? themeFromCookie(options.cookie) ?? undefined;
  const lang = options.cookie?.match(/(?:^|;\s*)ek_lang=(en|hi)/)?.[1] ?? 'en';

  return {
    html,
    headTags,
    isNotFound: !isKnownRoute(pathname, initialData),
    htmlAttributes: { lang, ...(theme ? { 'data-theme': theme, class: theme === 'dark' ? 'dark' : undefined } : {}) },
  };
}
