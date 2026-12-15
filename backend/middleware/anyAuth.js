// new file (decision D5). Auth for the new feature routes, accepted from users of
// BOTH sites, on the shared `users` collection:
//   - new site: `ek_access` cookie or Bearer token signed with JWT_ACCESS_SECRET ({ sub, role })
//   - old site: Bearer token signed with JWT_SECRET ({ id, role? }), which must belong to an active
//     user_devices row, the same rule as protect (middleware/authMiddleware.js).
// On success: req.user (lean users document, no password/token fields), req.userRole (old spelling,
// lib/roles.js), req.authSource ('v1' | 'legacy'), req.device for legacy tokens, and req.profileId
// (an own profile, see resolveProfile).
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import User from "../models/User.js";
import UserDevice from "../models/UserDevice.js";
import Profile from "../models/Profile.js";
import { normalizeRole, getUserRole } from "../lib/roles.js";
import { accessSecret } from "./v1Auth.js";
import { sessionIsValid } from "../lib/v1Session.js";

const HIDDEN_FIELDS =
  "-password -temp_password -passwordResetToken -passwordResetExpires -refreshTokenHashes";

const unauthorized = (res, message) => res.status(401).json({ success: false, message });

const isDisabled = (user) =>
  user.is_archived === 1 ||
  user.is_archived === true ||
  user.is_active === 0 ||
  user.is_active === false;

const readToken = (req) => {
  const header = req.headers.authorization;
  if (header && header.startsWith("Bearer ")) return header.slice(7);
  return req.cookies?.ek_access;
};

const loadUser = async (id) => {
  if (!mongoose.isValidObjectId(id)) return null;
  const user = await User.findById(id).select(HIDDEN_FIELDS).lean();
  return user && !isDisabled(user) ? user : null;
};

const tryV1 = async (token) => {
  let decoded;
  try {
    decoded = jwt.verify(token, accessSecret());
  } catch {
    return null;
  }
  if (!decoded?.sub) return null;
  const user = await loadUser(decoded.sub);
  // the session must still be listed and the role unchanged (lib/v1Session.js).
  if (!user || !sessionIsValid(decoded, user)) return null;
  delete user.v1SessionIds;
  return { user, source: "v1", auth: { sub: String(decoded.sub), role: decoded.role, sid: decoded.sid } };
};

const tryLegacy = async (token) => {
  if (!process.env.JWT_SECRET) return null;
  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return null;
  }
  // A must-change-password token is only good for /api/auth/first-time-password-change.
  if (!decoded?.id || decoded.purpose === "password_change") return null;
  const user = await loadUser(decoded.id);
  if (!user) return null;
  if (decoded.role && normalizeRole(decoded.role) !== getUserRole(user)) return null;
  const device = await UserDevice.findOne({
    access_token: token,
    user_id: user._id,
    is_active: true,
  }).lean();
  return device ? { user, source: "legacy", device } : null;
};

const authenticate = async (req) => {
  const token = readToken(req);
  if (!token) return null;
  return (await tryV1(token)) || (await tryLegacy(token));
};

const attach = (req, result) => {
  req.user = result.user;
  req.userRole = getUserRole(result.user);
  req.authSource = result.source;
  if (result.auth) req.auth = result.auth;
  if (result.device) req.device = result.device;
};

export const anyAuth = async (req, res, next) => {
  try {
    const result = await authenticate(req);
    if (!result) return unauthorized(res, "Not authorized");
    attach(req, result);
    return next();
  } catch (error) {
    console.error("anyAuth error:", error.message);
    return res.status(500).json({ success: false, message: "Server error" });
  }
};

// Like anyAuth, but a request without a valid token continues as a guest.
export const optionalAnyAuth = async (req, _res, next) => {
  try {
    const result = await authenticate(req);
    if (result) attach(req, result);
  } catch (error) {
    console.error("optionalAnyAuth error:", error.message);
  }
  next();
};

// The account's default profile, created on first use for accounts that have none (new-site sign-ups).
// The old site gives every account one, and per-profile data (F1 progress, watch history) needs it.
export async function defaultProfileId(user) {
  const owned = { user_id: user._id, is_archived: 0 };
  const existing =
    (await Profile.findOne({ ...owned, is_default_profile: 1 }).select("_id").lean()) ||
    (await Profile.findOne(owned).sort({ _id: 1 }).select("_id").lean());
  if (existing) return existing._id;
  const created = await Profile.findOneAndUpdate(
    { user_id: user._id, is_default_profile: 1 },
    {
      $setOnInsert: {
        first_name: user.first_name || String(user.name || "").split(" ")[0] || "Learner",
        last_name: user.last_name || null,
        is_active: 1,
        is_archived: 0,
      },
    },
    { upsert: true, new: true },
  )
    .select("_id")
    .lean();
  return created._id;
}

// Profile scope for learner features: `profile_id` header, query or body. When given it must be an active
// profile of the signed-in user (403 otherwise); without one the account's default profile is used, as the
// old site's checkProfileAccess does. Use after anyAuth.
export const resolveProfile = async (req, res, next) => {
  try {
    const raw = req.headers.profile_id || req.query?.profile_id || req.body?.profile_id;
    req.profileId = null;
    if (!raw) {
      req.profileId = await defaultProfileId(req.user);
      return next();
    }
    if (!mongoose.isValidObjectId(String(raw))) {
      return res.status(403).json({ success: false, message: "Access denied to this profile" });
    }
    const profile = await Profile.findOne({
      _id: raw,
      user_id: req.user._id,
      is_archived: false,
    })
      .select("_id")
      .lean();
    if (!profile) {
      return res.status(403).json({ success: false, message: "Access denied to this profile" });
    }
    req.profileId = profile._id;
    return next();
  } catch (error) {
    console.error("resolveProfile error:", error.message);
    return res.status(500).json({ success: false, message: "Error checking profile access" });
  }
};

// Owner filter for learner data: the user, narrowed to the profile when one is in scope.
export const ownerFilter = (req) => ({
  user_id: req.user._id,
  profile_id: req.profileId || null,
});

// The standard chain for a learner feature route.
export const learnerAuth = [anyAuth, resolveProfile];
