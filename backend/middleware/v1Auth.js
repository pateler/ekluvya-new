// new file. JS port of server/src/middleware/auth.ts for the /api/v1 compatibility
// routes (decision D5): `ek_access` cookie or Bearer token, signed with JWT_ACCESS_SECRET, payload
// { sub, role }. Error bodies match the frozen contract (docs/api-contract.md §0).
// MIGRATION-NOTE (audit phase 2): no /api/v1 route is mounted any more. Only the token secret (read by
// middleware/anyAuth.js and lib/v1Session.js) and signAccessToken (integration tests) are still used;
// the unused refresh/cookie/guard helpers moved to _archive/dropped/backend/middleware/.
import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { isProductionDeploy } from "../lib/safety.js";

// Same dev default as server/src/config/env.ts, so both servers accept each other's cookies in dev.
const DEV_ACCESS = "ekluvya-dev-access-secret-key-change-in-prod";
// MIGRATION-NOTE (audit phase 2): the startup check for this secret (assertV1AuthConfig) was never called,
// so a production server without JWT_ACCESS_SECRET would have accepted tokens signed with the public dev
// default. In production an unset or default secret now becomes a random per-process value: no token
// verifies against it, and nothing issues v1 tokens there.
const UNSET = crypto.randomBytes(32).toString("hex");
const inProduction = () => process.env.NODE_ENV === "production" || isProductionDeploy();

export const accessSecret = () => {
  const value = process.env.JWT_ACCESS_SECRET || "";
  if (inProduction() && (value.length < 32 || value === DEV_ACCESS)) return UNSET;
  return value || DEV_ACCESS;
};

// tokens carry the session id (sid) when there is one, see lib/v1Session.js.
const claims = (payload) => ({ sub: payload.sub, role: payload.role, ...(payload.sid ? { sid: payload.sid } : {}) });

export function signAccessToken(payload) {
  return jwt.sign(claims(payload), accessSecret(), { expiresIn: "15m" });
}
