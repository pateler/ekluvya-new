// account self-service for the new account page (frontend-handoff §3 ⚠️ rows),
// built for the DPDP Act 2023: data export (right to access) and soft-delete (right to erasure).
//
// changePassword   bcrypt, ≥ 8 chars; OTP-only accounts (no password) get 409; every other session ends.
// exportAccount    one JSON document with the account and every row keyed to it (user_id / userId) in the
//                  collections the app models; secrets (password, tokens, OTP/PIN hashes) are removed.
// deleteAccount    immediate soft-delete: the account is archived and deactivated, sign-in identifiers are
//                  anonymised (so the phone/e-mail can sign up again), profiles archived, every session and
//                  device revoked; `deletion` records when, why and the purge date (DPDP_PURGE_DAYS,
//                  default 30) for scripts/purgeDeletedAccounts.js. Learner rows stay, no longer linked
//                  to a person, until that purge. Accounts with studio/channel access are refused (406),
//                  as in the old DELETE /api/auth/delete-account.
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import UserDevice from "../models/UserDevice.js";
import Profile from "../models/Profile.js";

const users = () => mongoose.connection.collection("users");
const SECRET_KEY = /pass(word)?|token|secret|otp|pin_hash|pin$|hash/i;
const SKIP_MODELS = new Set(["User", "users", "SiteUser", "UserDevice", "admin_users", "Otp"]);
const EXPORT_ROW_CAP = 5000;

export class AccountError extends Error {
  constructor(status, message) {
    super(message);
    this.statusCode = status;
  }
}

const strip = (value) => {
  if (Array.isArray(value)) return value.map(strip);
  if (value && typeof value === "object" && !(value instanceof Date) && !(value instanceof mongoose.Types.ObjectId)) {
    return Object.fromEntries(Object.entries(value).filter(([k]) => !SECRET_KEY.test(k)).map(([k, v]) => [k, strip(v)]));
  }
  return value;
};

const oid = (id) => new mongoose.Types.ObjectId(String(id));

async function revokeEverySession(userId, reason) {
  const _id = oid(userId);
  await users().updateOne({ _id }, { $set: { v1SessionIds: [], refreshTokenHashes: [] } });
  await UserDevice.collection.updateMany({ user_id: _id, is_active: true }, { $set: { is_active: false, logout_reason: reason, logged_out_at: new Date() } });
}

export async function changePassword(userId, { current, next }) {
  if (typeof next !== "string" || next.length < 8 || next.length > 128) {
    throw new AccountError(422, "The new password must be 8 to 128 characters");
  }
  const user = await users().findOne({ _id: oid(userId) }, { projection: { password: 1 } });
  if (!user) throw new AccountError(404, "User not found");
  if (!user.password) throw new AccountError(409, "This account signs in with an OTP and has no password to change");
  if (typeof current !== "string" || !(await bcrypt.compare(current, user.password))) {
    throw new AccountError(401, "Current password is incorrect");
  }
  if (await bcrypt.compare(next, user.password)) throw new AccountError(422, "Choose a password you have not used here");
  const hash = await bcrypt.hash(next, 10);
  await users().updateOne({ _id: user._id }, { $set: { password: hash, passwordLastChanged: new Date(), updated_at: new Date() } });
  await revokeEverySession(user._id, "password_changed");
}

export async function exportAccount(userId) {
  const _id = oid(userId);
  const account = await users().findOne({ _id });
  if (!account) throw new AccountError(404, "User not found");
  const data = {};
  for (const model of Object.values(mongoose.models)) {
    if (SKIP_MODELS.has(model.modelName)) continue;
    const key = model.schema.path("user_id") ? "user_id" : model.schema.path("userId") ? "userId" : null;
    if (!key) continue;
    const name = model.collection.collectionName;
    if (data[name]) continue;
    const rows = await model.collection
      .find({ [key]: { $in: [_id, String(_id)] } })
      .limit(EXPORT_ROW_CAP)
      .toArray();
    if (rows.length) data[name] = strip(rows);
  }
  return {
    exported_at: new Date().toISOString(),
    format: "ekluvya-account-export/1",
    account: strip(account),
    data,
  };
}

export async function deleteAccount(userId, { reason } = {}) {
  const _id = oid(userId);
  const user = await users().findOne({ _id });
  if (!user || user.is_archived === 1 || user.is_archived === true) throw new AccountError(404, "User not found");
  const hasStudio =
    (Array.isArray(user.studio_user) && user.studio_user.length > 0) || (Array.isArray(user.roles_user) && user.roles_user.length > 0);
  if (hasStudio) {
    throw new AccountError(406, "You still have channel access. Please contact support before deleting your account.");
  }
  const now = new Date();
  const days = Math.max(Number.parseInt(process.env.DPDP_PURGE_DAYS || "", 10) || 30, 1);
  const stamp = now.getTime();
  await users().updateOne(
    { _id },
    {
      $set: {
        email: user.email ? `${user.email}-deleted-${stamp}` : null,
        phone: user.phone ? `${user.phone}-deleted-${stamp}` : null,
        mobile: user.mobile ? `${user.mobile}-deleted-${stamp}` : null,
        googleId: null,
        google_auth_id: null,
        google_user_id: null,
        facebook_auth_id: null,
        apple_auth_id: null,
        is_active: 0,
        is_archived: 1,
        deleted_at: now,
        deletion: {
          requested_at: now,
          reason: String(reason || "").slice(0, 500) || null,
          purge_after: new Date(stamp + days * 24 * 60 * 60 * 1000),
          purged_at: null,
        },
        updated_at: now,
      },
    },
  );
  await Profile.collection.updateMany({ user_id: { $in: [_id, String(_id)] } }, { $set: { is_active: 0, is_archived: 1 } });
  await revokeEverySession(_id, "account_deleted");
  return { requested: true, purge_after: new Date(stamp + days * 24 * 60 * 60 * 1000) };
}
