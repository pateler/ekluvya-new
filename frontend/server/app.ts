import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import compression from 'compression';
import helmet from 'helmet';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { env } from './env.js';
import { apiProxy } from './middleware/apiProxy.js';
import { legacyRedirectsMiddleware } from './middleware/redirects.js';

/** frontend/ (this file is server/app.ts in dev and dist/host/server/app.js in production). */
const ROOT = path.resolve(import.meta.dirname, import.meta.dirname.includes(`${path.sep}dist${path.sep}`) ? '../../..' : '..');

export interface CreateAppOptions {
  /** true: Vite middleware with HMR. false: the built client + SSR bundles in dist/. */
  dev: boolean;
  /** Default: env.BACKEND_URL. */
  backendUrl?: string;
  /** Default: true. Tests of the proxy/redirect layer turn SSR off. */
  ssr?: boolean;
}

type HtmlAttributes = Record<string, string | undefined>;
type RenderFn = (
  url: string,
  initialData?: unknown,
  options?: { cookie?: string },
) => { html: string; headTags: string; isNotFound: boolean; htmlAttributes?: HtmlAttributes };

const escapeAttr = (v: string) => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** Put the SSR html attributes (lang, data-theme from the ek-theme cookie) on the template's <html> tag. */
export function applyHtmlAttributes(template: string, attrs: HtmlAttributes | undefined): string {
  if (!attrs) return template;
  const rendered = Object.entries(attrs)
    .filter((e): e is [string, string] => typeof e[1] === 'string' && /^[a-z-]+$/.test(e[0]))
    .map(([k, v]) => ` ${k}="${escapeAttr(v)}"`)
    .join('');
  const theme = attrs['data-theme'];
  const style = theme ? ` style="color-scheme:${escapeAttr(theme)}"` : '';
  return template.replace(/<html[^>]*>/i, `<html${rendered}${style}>`);
}


export async function createApp(options: CreateAppOptions): Promise<Express> {
  const app = express();
  const backendUrl = options.backendUrl ?? env.BACKEND_URL;

  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(compression());
  app.use(helmet({ contentSecurityPolicy: false }));

  app.get('/healthz', (_req, res) => {
    res.json({ status: 'ok' });
  });
  // The backend owns the API and the SEO files; stream them untouched (cookies, raw bodies, Set-Cookie).
  const toBackend = apiProxy(backendUrl);
  app.use('/api', toBackend);
  app.get('/sitemap.xml', toBackend); // the old backend's sitemap; robots.txt is a static file in public/

  app.use(legacyRedirectsMiddleware);
  if (options.ssr === false) return app;

  let vite: import('vite').ViteDevServer | undefined;
  if (options.dev) {
    const { createServer } = await import('vite');
    vite = await createServer({ root: ROOT, server: { middlewareMode: true }, appType: 'custom' });
    app.use(vite.middlewares);
  } else {
    const distClient = path.join(ROOT, 'dist/client');
    app.use('/assets', express.static(path.join(distClient, 'assets'), { maxAge: '1y', immutable: true }));
    app.use(express.static(distClient, { index: false, maxAge: '7d' }));
  }

  const prodTemplate = options.dev ? '' : fs.readFileSync(path.join(ROOT, 'dist/client/index.html'), 'utf-8');
  const prodRender = options.dev
    ? undefined
    : ((await import(pathToFileURL(path.join(ROOT, 'dist/server/entry-server.js')).href)) as { render: RenderFn }).render;

  // Every remaining GET renders the app; unknown routes get a real 404 status.
  app.use(async (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    try {
      const url = req.originalUrl;
      let template = prodTemplate;
      let render = prodRender as RenderFn;
      if (vite) {
        template = await vite.transformIndexHtml(url, fs.readFileSync(path.join(ROOT, 'index.html'), 'utf-8'));
        render = ((await vite.ssrLoadModule('/src/entry-server.tsx')) as { render: RenderFn }).render;
      }
      // Public pages load their data client-side from the old routes (the v1 SSR payload endpoint is gone).
      const initialData = {};
      const { html, headTags, isNotFound, htmlAttributes } = render(url, initialData, { cookie: req.headers.cookie });
      const state = `<script>window.__EKLUVYA_INITIAL_DATA__=${JSON.stringify(initialData).replace(/</g, '\\u003c')};</script>`;
      // Function replacers: page text containing "$&" or "$1" must not be read as a replacement pattern.
      const page = applyHtmlAttributes(template, htmlAttributes)
        .replace('<!--app-head-->', () => headTags)
        .replace('<!--app-html-->', () => html)
        .replace('<!--app-state-->', () => state);
      res.status(isNotFound ? 404 : 200).set({ 'Content-Type': 'text/html' }).end(page);
    } catch (err) {
      if (vite && err instanceof Error) vite.ssrFixStacktrace(err);
      next(err);
    }
  });

  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[ssr]', err.message);
    res.status(500).type('text/plain').send('Internal server error');
  });

  return app;
}
