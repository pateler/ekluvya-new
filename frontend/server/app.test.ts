import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { applyHtmlAttributes, createApp } from './app.js';

/** A stand-in backend that records what reached it. */
let backend: http.Server;
let backendUrl: string;
const seen: { method?: string; url?: string; headers?: http.IncomingHttpHeaders; body?: string } = {};

beforeAll(async () => {
  backend = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      Object.assign(seen, { method: req.method, url: req.url, headers: req.headers, body: Buffer.concat(chunks).toString() });
      if (req.url?.startsWith('/api/v1/public/ssr-payload')) {
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ siteStats: { lessonsCount: 1 } }));
        return;
      }
      if (req.url === '/robots.txt') {
        res.writeHead(200, { 'Content-Type': 'text/plain' }).end('User-agent: *\nSitemap: https://ekluvya.guru/sitemap.xml');
        return;
      }
      res.writeHead(201, { 'Content-Type': 'application/json', 'Set-Cookie': ['a=1; Path=/; HttpOnly', 'b=2; Path=/'] });
      res.end(JSON.stringify({ proxied: true }));
    });
  });
  await new Promise<void>((resolve) => backend.listen(0, '127.0.0.1', resolve));
  backendUrl = `http://127.0.0.1:${(backend.address() as AddressInfo).port}`;
});

afterAll(() => new Promise<void>((resolve) => backend.close(() => resolve())));

describe('SSR host: /api proxy', () => {
  it('streams method, path, query, cookies and the raw body, and returns every Set-Cookie', async () => {
    const app = await createApp({ dev: false, ssr: false, backendUrl });
    const raw = '{ "event":  "payment.captured" }'; // spacing JSON.stringify would not reproduce (webhook HMACs)
    const res = await request(app)
      .post('/api/v1/billing/webhooks/razorpay?x=1')
      .set('Content-Type', 'application/json')
      .set('Cookie', 'ek_access=tok')
      .send(raw);
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ proxied: true });
    expect(res.headers['set-cookie']).toEqual(['a=1; Path=/; HttpOnly', 'b=2; Path=/']);
    expect(seen).toMatchObject({ method: 'POST', url: '/api/v1/billing/webhooks/razorpay?x=1', body: raw });
    expect(seen.headers?.cookie).toBe('ek_access=tok');
    expect(seen.headers?.['x-forwarded-for']).toMatch(/127\.0\.0\.1$/);
    expect(seen.headers?.['x-forwarded-proto']).toBe('http');
  });

  it('proxies sitemap.xml to the backend (robots.txt is a static file)', async () => {
    const app = await createApp({ dev: false, ssr: false, backendUrl });
    const res = await request(app).get('/sitemap.xml');
    expect(res.status).toBe(201);
    expect(seen.url).toBe('/sitemap.xml');
  });

  it('answers 502 when the backend is down; /healthz stays local', async () => {
    const app = await createApp({ dev: false, ssr: false, backendUrl: 'http://127.0.0.1:9' });
    expect((await request(app).get('/api/health')).status).toBe(502);
    expect((await request(app).get('/healthz')).body).toEqual({ status: 'ok' });
  });
});

describe('SSR host: legacy redirects', () => {
  it('301s old-site URLs and keeps the query; writes are not redirected', async () => {
    const app = await createApp({ dev: false, ssr: false, backendUrl });
    const res = await request(app).get('/watch/3/vid42?t=30');
    expect(res.status).toBe(301);
    expect(res.headers.location).toBe('/app/watch/v/vid42?t=30');
    expect((await request(app).get('/watch/3/7')).headers.location).toBe('/app/watch/v/7');
    expect((await request(app).get('/app/courses')).headers.location).toBe('/home/courses');
    expect((await request(app).post('/quiz')).status).not.toBe(301);
  });
});

describe('SSR host: <html> attributes', () => {
  it('puts the ek-theme attributes on <html>', () => {
    const template = '<!doctype html><html lang="en"><head></head>';
    expect(applyHtmlAttributes(template, { lang: 'hi', 'data-theme': 'dark', class: 'dark' })).toBe(
      '<!doctype html><html lang="hi" data-theme="dark" class="dark" style="color-scheme:dark"><head></head>',
    );
    expect(applyHtmlAttributes(template, { lang: 'en', class: undefined })).toBe('<!doctype html><html lang="en"><head></head>');
    expect(applyHtmlAttributes(template, { lang: '"><script>' })).toContain('lang="&quot;>&lt;script>"');
  });
});
