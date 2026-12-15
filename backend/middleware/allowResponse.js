// Applies a deny-by-default allow-list (lib/fieldAllowList.js) to the `data` of a {success:true,data} reply,
// without touching the controller. Used on the dashboard routes the frontend calls; the v2 controllers filter inline.
// Error replies pass through unchanged (they carry only a message).
import { audit } from "../services/accessAuditService.js";

export const allowResponse = (allow, name) => (req, res, next) => {
  const json = res.json.bind(res);
  res.json = (body) => {
    if (body && body.success === true && body.data !== undefined && res.statusCode < 400) return json({ ...body, data: allow(name, body.data) });
    return json(body);
  };
  next();
};

/** Writes one AccessAudit row after a successful reply (status < 400). targetOf(req) gives the target id. */
export const auditOnSuccess = (targetType, action, targetOf) => (req, res, next) => {
  res.once("finish", () => {
    if (res.statusCode < 400 && req.user) void audit(req, { targetType, targetId: targetOf(req), action });
  });
  next();
};

/** GET -> read limiter, anything else -> write limiter. */
export const byMethod = (read, write) => (req, res, next) => (req.method === "GET" || req.method === "HEAD" ? read : write)(req, res, next);
