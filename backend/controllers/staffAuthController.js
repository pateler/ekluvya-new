// new file (audit phase 4). Username + password sign-in for TEACHER and PARENT accounts only.
//   POST /api/auth/staff-login            { username, password, role?, deviceId?, sessionId?, forceLogout? }
//   POST /api/auth/staff-forgot           { username }                  -> always the same neutral answer
//   POST /api/auth/staff-change-password  { currentPassword, newPassword } (signed in)
// Every login failure answers 401 "Invalid username or password" (429 with Retry-After once locked), whether
// the username is unknown, the password wrong, the role not a teacher/parent or the account disabled. Unknown
// usernames still cost one bcrypt compare. Success answers exactly like the old logins:
// { success, isNewUser:false, token, refreshToken, deviceInfo, user } (+ mustChangePassword).
import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import User from "../models/User.js";
import PasswordResetRequest from "../models/PasswordResetRequest.js";
import StaffAccountAudit from "../models/StaffAccountAudit.js";
import { getUserRole, isRoleAllowedToLogin, normalizeRole } from "../lib/roles.js";
import { STAFF_ROLES, hashPassword, isValidUsername, normalizeUsername, passwordProblem, verifyPassword } from "../lib/staffPassword.js";
import { clearFailures, lockedFor, recordFailure } from "../lib/staffLockout.js";
import { hashIp } from "../services/accessAuditService.js";
import {
  buildAuthUserResponse,
  detectDeviceConflict,
  forceLogoutAllOtherDevices,
  saveUserDevice,
} from "./authController.js";

// Same claims and lifetimes as the old generateToken / generateRefreshToken (authController.js), plus a random
// jwtid: two sign-ins in the same second would otherwise mint the same token, which user_devices.access_token
// (unique) refuses.
const signAccess = (id, role) =>
  jwt.sign({ id: String(id), userId: String(id), role: normalizeRole(role) }, process.env.JWT_SECRET, { expiresIn: "7d", jwtid: crypto.randomUUID() });
const signRefresh = (id, role) =>
  jwt.sign({ id: String(id), role: normalizeRole(role) }, process.env.JWT_REFRESH_SECRET || process.env.JWT_SECRET, { expiresIn: "30d", jwtid: crypto.randomUUID() });

export const INVALID = "Invalid username or password";
export const FORGOT_NEUTRAL =
  "If this username belongs to a teacher or parent account, your school administrator has been asked to reset the password. They will share the new one with you.";

const isDisabled = (u) => u.is_active === 0 || u.is_active === false || u.is_archived === 1 || u.is_archived === true;

const locked = (res, seconds) => {
  res.set("Retry-After", String(seconds));
  return res.status(429).json({ success: false, message: INVALID, retryAfter: seconds });
};

export const staffLogin = async (req, res) => {
  try {
    const username = normalizeUsername(req.body?.username);
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const wanted = req.body?.role === undefined || req.body?.role === "" ? null : String(req.body.role).toLowerCase();
    if (!STAFF_ROLES.some((r) => isRoleAllowedToLogin(r))) {
      return res.status(403).json({ success: false, message: "Sign-in for this account type is not available here." });
    }

    const wait = lockedFor(username, req.ip);
    if (wait) return locked(res, wait);

    const candidate =
      isValidUsername(username) && password && password.length <= 128
        ? await User.findOne({ username, role: { $in: STAFF_ROLES } }).select("+passwordHash").lean()
        : null;
    // One bcrypt compare on every path (the dummy hash when there is no account).
    const passwordOk = await verifyPassword(password, candidate?.passwordHash);
    const role = candidate ? getUserRole(candidate) : null;
    const ok =
      passwordOk &&
      candidate &&
      STAFF_ROLES.includes(role) &&
      isRoleAllowedToLogin(role) &&
      (!wanted || wanted === role) &&
      !isDisabled(candidate);

    if (!ok) {
      const until = recordFailure(username, req.ip);
      if (candidate) {
        const $set = until ? { lockedUntil: new Date(until) } : {};
        User.updateOne({ _id: candidate._id }, { $inc: { failedLoginCount: 1 }, $set }).catch(() => {});
      }
      if (until) return locked(res, Math.ceil((until - Date.now()) / 1000));
      return res.status(401).json({ success: false, message: INVALID });
    }

    const { deviceId, deviceName, sessionId, forceLogout } = req.body;
    if (deviceId) {
      const { hasConflict, conflictDevice, activeDevicesCount } = await detectDeviceConflict(candidate._id, deviceId, sessionId);
      if (hasConflict && !forceLogout) {
        return res.status(409).json({
          success: false,
          message: "Device conflict detected",
          hasConflict: true,
          currentDeviceName: conflictDevice.device_name || "another device",
          currentDeviceId: conflictDevice.device_id,
          activeDevicesCount: activeDevicesCount || 1,
        });
      }
      if (hasConflict && forceLogout) await forceLogoutAllOtherDevices(candidate._id, deviceId, sessionId);
    }

    clearFailures(username, req.ip);
    const user =
      (await User.findByIdAndUpdate(
        candidate._id,
        { $set: { lastLogin: new Date(), updated_at: new Date(), failedLoginCount: 0 }, $unset: { lockedUntil: 1 }, $inc: { loginCount: 1 } },
        { new: true },
      ).lean()) || candidate;
    const token = signAccess(user._id, role);
    const refreshToken = signRefresh(user._id, role);
    if (deviceName) req.body.device_name = deviceName;
    if (deviceId) req.body.device_id = deviceId;
    if (sessionId) req.body.session_id = sessionId;
    const { device, removedDevicesCount } = await saveUserDevice(user._id, req, token, refreshToken);
    // Demo accounts (local only) are exempt from the first-login password change.
    const mustChangePassword = Boolean(user.mustChangePassword) && !user.isSample;
    return res.json({
      success: true,
      isNewUser: false,
      token,
      refreshToken,
      mustChangePassword,
      deviceInfo: { device_id: device.device_id, device_name: device.device_name, removedDevices: removedDevicesCount },
      user: { ...buildAuthUserResponse(user), username: user.username, mustChangePassword },
    });
  } catch (error) {
    console.error("staffLogin:", error.message);
    return res.status(500).json({ success: false, message: "Sign-in failed. Please try again." });
  }
};

export const staffForgot = async (req, res) => {
  try {
    const username = normalizeUsername(req.body?.username);
    if (isValidUsername(username)) {
      const user = await User.findOne({ username, role: { $in: STAFF_ROLES } }).select("_id").lean();
      // One open request per account is enough for the admin; unknown usernames store nothing.
      if (user && !(await PasswordResetRequest.exists({ userId: user._id, status: "open" }))) {
        await PasswordResetRequest.create({ userId: user._id, ipHash: hashIp(req.ip) });
      }
    }
    return res.json({ success: true, message: FORGOT_NEUTRAL });
  } catch (error) {
    console.error("staffForgot:", error.message);
    return res.json({ success: true, message: FORGOT_NEUTRAL });
  }
};

export const staffChangePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body ?? {};
    const user = await User.findById(req.user._id).select("+passwordHash").lean();
    const role = user ? getUserRole(user) : null;
    if (!user || !STAFF_ROLES.includes(role) || !user.passwordHash) {
      return res.status(403).json({ success: false, message: "This account does not use a username and password." });
    }
    if (!(await verifyPassword(currentPassword, user.passwordHash))) {
      return res.status(401).json({ success: false, message: "Current password is incorrect" });
    }
    const problem = passwordProblem(newPassword, user.username);
    if (problem) return res.status(400).json({ success: false, message: problem });
    if (await verifyPassword(newPassword, user.passwordHash)) {
      return res.status(400).json({ success: false, message: "Choose a password you have not used here." });
    }
    await User.updateOne(
      { _id: user._id },
      { $set: { passwordHash: await hashPassword(newPassword), mustChangePassword: false, passwordChangedAt: new Date(), updated_at: new Date() } },
    );
    await StaffAccountAudit.create({ actorId: user._id, actorRole: role, targetId: user._id, targetRole: role, action: "change_password", ipHash: hashIp(req.ip) });
    return res.json({ success: true, message: "Password changed successfully" });
  } catch (error) {
    console.error("staffChangePassword:", error.message);
    return res.status(500).json({ success: false, message: "Failed to change password" });
  }
};
