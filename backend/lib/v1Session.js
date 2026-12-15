// server-side sessions for the new site's cookie JWTs.
// Every login gets a session id (`sid`) that goes into both the access and the refresh token and is
// kept on the users document (v1SessionIds). A token whose sid is no longer listed is refused, so
// logout and the session limit take effect at once instead of when the 15-minute access token expires.
// The list is capped at DEVICE_LIMIT (default 5): the oldest session is dropped on a new login.
// Tokens issued before sids existed (no sid claim) are still accepted until they expire.
import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { normalizeRole } from "./roles.js";
import { accessSecret } from "../middleware/v1Auth.js";

export function sessionLimit() {
  const value = Number.parseInt(process.env.DEVICE_LIMIT || "", 10);
  return Number.isFinite(value) && value > 0 ? Math.min(value, 20) : 5;
}

/** Appends `item` and keeps the newest sessionLimit() entries. */
export const pushCapped = (list, item) => [...(list || []), item].slice(-sessionLimit());

export const isDisabledUser = (user) =>
  user.is_archived === 1 ||
  user.is_archived === true ||
  user.is_active === 0 ||
  user.is_active === false;

/**
 * Checks a decoded v1 token against the stored user (raw document or lean object).
 * Refuses disabled accounts, revoked sessions and a role claim that no longer matches.
 */
export function sessionIsValid(decoded, user) {
  if (!user || isDisabledUser(user)) return false;
  if (decoded.role && normalizeRole(decoded.role) !== normalizeRole(user.role)) return false;
  if (decoded.sid && !(user.v1SessionIds || []).includes(decoded.sid)) return false;
  return true;
}

/** Verifies a new-site access token and loads its user from `users`. Returns null when invalid. */
export async function verifyV1Access(token) {
  if (!token) return null;
  let decoded;
  try {
    decoded = jwt.verify(token, accessSecret());
  } catch {
    return null;
  }
  if (!decoded?.sub || !mongoose.isValidObjectId(String(decoded.sub))) return null;
  const user = await mongoose.connection
    .collection("users")
    .findOne(
      { _id: new mongoose.Types.ObjectId(String(decoded.sub)) },
      { projection: { role: 1, is_active: 1, is_archived: 1, v1SessionIds: 1 } },
    );
  return sessionIsValid(decoded, user) ? { decoded, user } : null;
}

// refresh tokens were stored as bcrypt hashes. bcrypt reads only the first
// 72 bytes, and every refresh token of one user shares that prefix (JWT header + start of the payload),
// so any of the user's refresh tokens matched any stored hash: logout and rotation never revoked one.
// They are now stored as SHA-256 (the tokens are long random-signed values, so a fast hash is fine) and
// compared in constant time. Old bcrypt entries are no longer trusted; those users sign in again.
export const hashRefreshToken = (token) => `sha256:${crypto.createHash("sha256").update(String(token)).digest("hex")}`;

export function refreshTokenMatches(token, stored) {
  if (typeof stored !== "string" || !stored.startsWith("sha256:")) return false;
  const a = Buffer.from(hashRefreshToken(token));
  const b = Buffer.from(stored);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
