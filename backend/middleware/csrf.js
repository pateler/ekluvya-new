// CSRF guard for cookie sessions. The new site's ek_access / ek_refresh cookies are
// SameSite=Lax, which already stops cross-site POSTs from carrying them in current browsers; this adds an
// Origin check (OWASP "verify origin with standard headers") for state-changing requests that would be
// authenticated by a cookie:
//   - safe methods (GET/HEAD/OPTIONS) pass;
//   - requests without an auth cookie pass (nothing to forge), as do requests with an Authorization
//     header (every auth middleware prefers the header, and a cross-site page cannot set it);
//   - otherwise Origin (or, failing that, Referer) must be an allowed origin or this API's own origin.
import { sendRsp } from "../lib/response.js";

const SAFE = new Set(["GET", "HEAD", "OPTIONS"]);
const COOKIE_NAMES = ["ek_access", "ek_refresh"];

const originOf = (value) => {
  try {
    return new URL(String(value)).origin;
  } catch {
    return "";
  }
};

export function csrfOriginCheck(allowedOrigins) {
  const allowed = new Set(allowedOrigins.map((o) => originOf(o)).filter(Boolean));
  return (req, res, next) => {
    if (SAFE.has(req.method)) return next();
    if (req.headers.authorization) return next();
    if (!COOKIE_NAMES.some((name) => req.cookies?.[name])) return next();

    const origin = originOf(req.headers.origin) || originOf(req.headers.referer);
    const host = req.get("x-forwarded-host") || req.get("host");
    const self = host ? `${req.protocol}://${host}` : "";
    if (origin && (allowed.has(origin) || origin === self)) return next();

    console.warn(`[csrf] refused ${req.method} ${req.originalUrl.split("?")[0]} from origin ${origin || "(none)"}`);
    return sendRsp(res, 403, "Request origin not allowed");
  };
}
