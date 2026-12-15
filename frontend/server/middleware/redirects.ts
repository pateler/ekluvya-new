import type { NextFunction, Request, Response } from 'express';
import { resolveLegacyRedirect, withSearch } from '../../src/shared/constants.js';

/** 301 for old-site URLs: exact LEGACY_REDIRECTS and the PATTERN_REDIRECTS table the client router also uses. */
export function legacyRedirectsMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  const target = resolveLegacyRedirect(req.path);
  if (target) {
    const qs = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
    // MIGRATION-NOTE (audit phase 3): withSearch keeps a target's own query (/notes -> /my-learning/list?tab=notes).
    res.redirect(301, withSearch(target, qs));
    return;
  }
  next();
}
