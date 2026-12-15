import http from 'node:http';
import https from 'node:https';
import type { Request, RequestHandler, Response } from 'express';

/**
 * Streams /api/* to the backend unchanged: method, path, query, cookies, raw body (so webhook HMACs still
 * match) and every response header, Set-Cookie included. Mount it before any body parser.
 */
export function apiProxy(target: string): RequestHandler {
  const base = new URL(target);
  const client = base.protocol === 'https:' ? https : http;
  const prefix = base.pathname.replace(/\/+$/, '');

  return (req: Request, res: Response) => {
    const headers: http.OutgoingHttpHeaders = { ...req.headers, host: base.host };
    delete headers.connection;
    // Replace, not append: the backend trusts one proxy hop, so this must be the IP this server resolved.
    headers['x-forwarded-for'] = req.ip ?? req.socket.remoteAddress ?? '';
    headers['x-forwarded-proto'] = req.protocol;
    headers['x-forwarded-host'] = req.headers.host ?? '';

    const upstream = client.request(
      {
        protocol: base.protocol,
        hostname: base.hostname,
        port: base.port,
        method: req.method,
        path: `${prefix}${req.originalUrl}`,
        headers,
      },
      (upRes) => {
        res.writeHead(upRes.statusCode ?? 502, upRes.headers);
        upRes.pipe(res);
      },
    );
    upstream.on('error', (err) => {
      console.error('[api-proxy]', err.message);
      if (res.headersSent) res.destroy();
      else res.status(502).json({ error: 'Backend unavailable' });
    });
    req.on('aborted', () => upstream.destroy());
    req.pipe(upstream);
  };
}
