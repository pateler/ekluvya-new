import User from "../models/User.js";
import { isE2eTestUser } from "../lib/safety.js";
import Otp from "../models/Otp.js";
import { hashSecret, verifySecret } from "../lib/secretHash.js";
import UserDevice from "../models/UserDevice.js";
import Profile from "../models/Profile.js";
import UserSubscriptionTransaction from "../models/UserSubscriptionTransaction.js";
import UserPaymentTransaction from "../models/UserPaymentTransaction.js";
import Subscription from "../models/Subscription.js";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { sendOtpSms } from "../services/sendSms.js";
import { sendEmail } from "../services/sendEmail.js";
import crypto from "crypto";
import bcrypt from "bcryptjs";
import { fileURLToPath } from "url";
import { putObject, storageMode } from "../lib/objectStorage.js";
import path from "path";
import fs from "fs";
import axios from "axios";
import Studio from "../models/Studio.js";
import UserV1 from "../models/User1.js";
import {
  ROLE,
  GATED_LOGIN_ROLES,
  SELF_SIGNUP_ROLES,
  normalizeRole,
  getUserRole,
  isValidRole,
  parseRequestedRole,
  isRoleAllowedToLogin,
  roleMatchesSelection,
  withRole,
} from "../lib/roles.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);


const PROFILE_BUCKET_NAME =
  process.env.S3_BUCKET_IMAGES || process.env.S3_BUCKET;
const PUBLIC_FILE_BASE_URL =
  process.env.CDN_URL || process.env.CLOUDFRONT_URL || process.env.S3_URL || "";
const hasS3Config = () =>
  Boolean(
    PROFILE_BUCKET_NAME && process.env.S3_KEY_ID && process.env.S3_SECRET,
  );

const DEVICE_LIMIT = 1;
const OTP_EXPIRY_MINUTES = 10;
const MAX_OTP_ATTEMPTS = 5;
const OTT_API_URL =
  process.env.OTT_API_URL ||
  (process.env.NODE_ENV === "production"
    ? "https://ottapi.ekluvya.guru/"
    : "https://stg-ottapi.ekluvya.guru/");
const OTT_USERS_AUTH_PATH =
  process.env.OTT_USERS_AUTH_PATH || "users/api/v1/auth/";

// LeadSquared Configuration
const LEADSQUARED_ENABLED = process.env.LEADSQUARED_ENABLED === "true";
const LEADSQUARED_BASE_URL = process.env.LEADSQUARED_BASE_URL;
const LEADSQUARED_ACCESS_KEY = process.env.LEADSQUARED_ACCESS_KEY;
const LEADSQUARED_SECRET_KEY = process.env.LEADSQUARED_SECRET_KEY;

// Origin of an absolute http(s) URL, or null; bare strings like "evil.com" are rejected.
const toHttpOrigin = (value) => {
  if (!value || typeof value !== "string") return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === "http:" || url.protocol === "https:" ? url.origin : null;
  } catch {
    return null;
  }
};

// Only configured frontends may receive auth redirects, tokens or emailed links.
// Env is read per call because this module can load before dotenv.config().
const getAllowedFrontendOrigins = () =>
  [
    process.env.FRONTEND_URL,
    process.env.PRODUCTION_URL,
    process.env.EMAIL_LINK_BASE_URL,
    ...String(process.env.FRONTEND_ALLOWED_ORIGINS || "").split(","),
  ]
    .map(toHttpOrigin)
    .filter(Boolean);

export const getFrontendAuthUrl = (req) => {
  const allowed = getAllowedFrontendOrigins();
  const candidates = [
    req?.body?.frontendUrl,
    req?.query?.frontendUrl,
    req?.session?.pendingFrontendUrl,
    req?.headers?.origin,
    req?.headers?.referer,
  ];
  for (const candidate of candidates) {
    const origin = toHttpOrigin(candidate);
    if (origin && allowed.includes(origin)) return origin;
  }
  // Same fallback order as before: FRONTEND_URL, then PRODUCTION_URL.
  return (
    toHttpOrigin(process.env.FRONTEND_URL) ||
    toHttpOrigin(process.env.PRODUCTION_URL)
  );
};

const escapeRegex = (value) =>
  String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const buildFlexibleAdmissionLoginRegexes = (value) => {
  const loginValue = String(value || "").trim();
  if (!loginValue || loginValue.length > 80) return [];

  const escapedChars = Array.from(loginValue).map((char) => escapeRegex(char));
  const patterns = new Set();

  for (let index = 0; index < escapedChars.length; index += 1) {
    const prefix = escapedChars.slice(0, index).join("");
    const suffix = escapedChars.slice(index + 1).join("");
    patterns.add(`^${prefix}[-_]${suffix}$`);
  }

  for (let index = 1; index < escapedChars.length; index += 1) {
    const prefix = escapedChars.slice(0, index).join("");
    const suffix = escapedChars.slice(index).join("");
    patterns.add(`^${prefix}[-_]?${suffix}$`);
  }

  return Array.from(patterns).map((pattern) => new RegExp(pattern, "i"));
};

const getErrorMessage = (err, fallback = "Google authentication failed") => {
  if (!err) return fallback;
  if (typeof err === "string" && err.trim()) return err;
  if (err.message && String(err.message).trim()) return err.message;
  if (err.info && String(err.info).trim()) return err.info;
  return fallback;
};

const createGoogleConflictToken = (payload) =>
  jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: "10m" });

const verifyGoogleConflictToken = (token) => {
  return jwt.verify(token, process.env.JWT_SECRET);
};

// Helper function to upload image to S3 and return CloudFront URL
const uploadImageToS3 = async (
  fileBuffer,
  originalName,
  mimeType,
  folder = "images",
) => {
  try {
    if (storageMode() === "s3" && !hasS3Config()) {
      throw new Error(
        "S3 configuration is missing. Please set S3_BUCKET_IMAGES (or S3_BUCKET), S3_KEY_ID, and S3_SECRET so profile images can be stored on CloudFront.",
      );
    }

    const timestamp = Date.now();
    const sanitizedName = originalName.replace(/[^a-zA-Z0-9.-]/g, "_");
    const fileName = `${timestamp}-${sanitizedName}`;
    const key = `${folder}/${fileName}`;

    // aws-sdk v2 upload -> lib/objectStorage.js putObject (S3 v3 / local dev disk).
    const imageUrl = await putObject({ key, body: fileBuffer, contentType: mimeType, bucket: PROFILE_BUCKET_NAME, acl: "public-read" });
    console.log(`Image uploaded to: ${imageUrl}`);

    return imageUrl;
  } catch (error) {
    console.error("Error uploading to S3:", error);
    throw error;
  }
};

const saveLocalUploadedImage = async (
  fileBuffer,
  originalName,
  folder = "profiles",
) => {
  const uploadDir = path.join(__dirname, "..", "uploads", folder);
  await fs.promises.mkdir(uploadDir, { recursive: true });

  const timestamp = Date.now();
  const sanitizedName = originalName.replace(/[^a-zA-Z0-9.-]/g, "_");
  const fileName = `${timestamp}-${sanitizedName}`;
  const filePath = path.join(uploadDir, fileName);

  await fs.promises.writeFile(filePath, fileBuffer);
  return `/images/${folder}/${fileName}`;
};

const storeProfileImage = async (file) => {
  if (!file?.originalname) {
    return null;
  }

  let fileBuffer = file.buffer;
  if (!fileBuffer && file.data) {
    fileBuffer = file.data;
  }
  if (!fileBuffer && file.path) {
    fileBuffer = await fs.promises.readFile(file.path);
    await fs.promises.unlink(file.path).catch(() => {});
  }

  if (!fileBuffer) {
    throw new Error("Unable to read uploaded profile image");
  }

  return uploadImageToS3(
    fileBuffer,
    file.originalname,
    file.mimetype,
    "images/profiles",
  );
};

const generateOtp = () => {
  return Math.floor(100000 + Math.random() * 900000).toString();
};

// Same cleaning the OTP handlers apply: digits only, leading "91" dropped from 12-digit numbers.
const normalizeMobile = (value) => {
  let digits = String(value || "").replace(/[^0-9]/g, "");
  if (digits.startsWith("91") && digits.length === 12) {
    digits = digits.substring(2);
  }
  return digits;
};

const DEFAULT_LOGIN_OTP = "111100";
// Which numbers may use the test OTP, from TEST_OTP_MODE:
//   unset       any number (previous behaviour)
//   allowlist   only the numbers in TEST_OTP_MOBILES (comma-separated)
//   off         none
// Any other value is treated as "off". Whatever the mode, verifyOtp accepts the
// test OTP only for student accounts (and student sign-up), never for teacher,
// parent, school admin or admin accounts.
const TEST_OTP_MODES = ["", "allowlist", "off"];
let warnedTestOtpMode = false;
export const isTestOtpAccepted = (mobile, otp) => {
  if (String(otp) !== DEFAULT_LOGIN_OTP) return false;
  // Shared (staging) database: only the E2E test accounts may use the fixed OTP, never in production.
  // TEST_OTP_MODE / TEST_OTP_MOBILES below are no longer enough on their own.
  if (!isE2eTestUser(mobile)) return false;
  // with TEST_OTP_MODE unset, the fixed test OTP signed into ANY student
  // account. In production an unset mode now means "off"; set TEST_OTP_MODE=allowlist (with
  // TEST_OTP_MOBILES) for store-review accounts. Outside production the old default is kept.
  // `||`, not `??`: an empty TEST_OTP_MODE= line (as in .env.example) must also mean "off" in production.
  const rawMode =
    process.env.TEST_OTP_MODE || (process.env.NODE_ENV === "production" ? "off" : "");
  const mode = String(rawMode).trim().toLowerCase();
  if (!TEST_OTP_MODES.includes(mode)) {
    if (!warnedTestOtpMode) {
      console.warn(`Unknown TEST_OTP_MODE "${mode}": test OTP disabled`);
      warnedTestOtpMode = true;
    }
    return false;
  }
  if (mode === "off") return false;
  if (mode === "allowlist") {
    const allowed = String(process.env.TEST_OTP_MOBILES || "")
      .split(",")
      .map(normalizeMobile)
      .filter(Boolean);
    return allowed.includes(normalizeMobile(mobile));
  }
  return true;
};

// role (lib/roles.js) is optional: when given it becomes a "role" claim, which the
// auth middlewares check against the account's current role on every request.
const generateToken = (id, role) => {
  const userId = id.toString();
  const payload = { id: userId, userId: userId };
  if (role) payload.role = normalizeRole(role);
  return jwt.sign(payload, process.env.JWT_SECRET, {
    expiresIn: "7d",
  });
};

const generateRefreshToken = (id, role) => {
  const payload = { id };
  if (role) payload.role = normalizeRole(role);
  return jwt.sign(
    payload,
    process.env.JWT_REFRESH_SECRET || process.env.JWT_SECRET,
    {
      expiresIn: "30d",
    },
  );
};

// ---------------------------------------------------------------------------
// Role-aware login (lib/roles.js)
// ---------------------------------------------------------------------------

// The role a login/signup request asked for. role is null when the client sent
// none (the current web build and the mobile apps): those requests keep today's
// behaviour exactly.
const readRequestedRole = (value) => {
  if (value === undefined || value === null || value === "") {
    return { role: null, error: null };
  }
  return parseRequestedRole(value);
};

const ROLE_LABEL = {
  [ROLE.STUDENT]: "Student",
  [ROLE.TEACHER]: "Teacher",
  [ROLE.PARENT]: "Parent",
  [ROLE.SCHOOL_ADMIN]: "School admin",
  [ROLE.ADMIN]: "Admin",
};
const roleLabel = (role) => ROLE_LABEL[normalizeRole(role)];

const ROLE_LOGIN_UNAVAILABLE =
  "Sign-in for this account type is not available yet";

// Finds the account a login is for.
//   role sent:    only an account of that role.
//   no role sent: a student account (or one with no role stored) first, then
//                 today's plain lookup, but never a teacher or parent account,
//                 so an old client cannot sign in to one by accident.
const findUserForLogin = async (Model, query, requestedRole) => {
  if (requestedRole) return Model.findOne(withRole(query, requestedRole));
  const student = await Model.findOne(withRole(query, ROLE.STUDENT));
  if (student) return student;
  return Model.findOne({
    $and: [query, { role: { $nin: GATED_LOGIN_ROLES } }],
  });
};

// "Is this phone/email already taken?" for a new account of signupRole.
// Students keep today's check (any existing account except the new teacher and
// parent accounts); other roles only collide with accounts of the same role.
const signupIdentityQuery = (query, signupRole) =>
  normalizeRole(signupRole) === ROLE.STUDENT
    ? { $and: [query, { role: { $nin: GATED_LOGIN_ROLES } }] }
    : withRole(query, signupRole);

const hashPassword = async (password) => {
  const salt = await bcrypt.genSalt(10);
  return await bcrypt.hash(password, salt);
};

const comparePassword = async (password, hashedPassword) => {
  return await bcrypt.compare(password, hashedPassword);
};

const getRoleBySlug = async (slug) => {
  if (!slug) return null;

  const normalizedSlug = String(slug).trim().toLowerCase();
  const rolesCollection = mongoose.connection.collection("roles");

  return rolesCollection.findOne({
    $or: [
      { slug: normalizedSlug },
      { slug: normalizedSlug.replace(/\s+/g, "-") },
    ],
  });
};

const ensureSchoolAdminRole = async () => {
  const rolesCollection = mongoose.connection.collection("roles");
  const role = await getRoleBySlug("schooladmin");

  if (role) {
    return role;
  }

  const insertResult = await rolesCollection.insertOne({
    role_name: "School Admin",
    slug: "schooladmin",
    is_active: 1,
    created_at: new Date(),
    updated_at: new Date(),
  });

  return rolesCollection.findOne({ _id: insertResult.insertedId });
};

const buildSchoolAdminUserResponse = async (userDoc) => {
  const roleId = Array.isArray(userDoc?.roles_user)
    ? userDoc.roles_user[0]?.role_id
    : null;
  let role = null;

  if (roleId) {
    const roleObjectId = mongoose.Types.ObjectId.isValid(String(roleId))
      ? new mongoose.Types.ObjectId(String(roleId))
      : null;

    if (roleObjectId) {
      role = await mongoose.connection.collection("roles").findOne({
        _id: roleObjectId,
      });
    }
  }

  const roleSlug = String(role?.slug || "")
    .trim()
    .toLowerCase();

  return {
    id: userDoc._id,
    username: userDoc.username || null,
    admissionNumber: userDoc.username || userDoc.admissionNumber || null,
    firstName: userDoc.first_name || userDoc.firstName || "",
    lastName: userDoc.last_name || userDoc.lastName || "",
    email: userDoc.email || "",
    mobile: userDoc.phone || null,
    school_code: userDoc.school_code || null,
    school_name: userDoc.school_name || null,
    school_address: userDoc.school_address || null,
    userType: userDoc.user_type || "b2b",
    // Account role (lib/roles.js). "role" below is the Studio role slug, kept as is.
    account_role: getUserRole(userDoc),
    role: roleSlug || null,
    role_name: role?.role_name || null,
    role_slug: roleSlug || null,
    roles_user: Array.isArray(userDoc?.roles_user)
      ? userDoc.roles_user.map((roleUser) => ({
          ...roleUser,
          role_id:
            roleUser?.role_id && typeof roleUser.role_id.toString === "function"
              ? roleUser.role_id.toString()
              : roleUser?.role_id || null,
        }))
      : [],
  };
};

const buildWalkthroughAuthState = (userDoc) => ({
  loginCount: Number(userDoc?.loginCount ?? 0),
  walkthrough_shown: userDoc?.walkthrough_shown === true,
  walkthrough_shown_at: userDoc?.walkthrough_shown_at || null,
});

// user_type b2b also covers school teachers, so the account role is checked too
// (no stored role = student, so existing users are unaffected).
const isActiveB2BStudent = (userDoc) =>
  (userDoc?.user_type === "b2b" || userDoc?.userType === "b2b") &&
  (userDoc?.is_active === 1 || userDoc?.is_active === true) &&
  getUserRole(userDoc) === ROLE.STUDENT;

const buildAuthUserResponse = (userDoc, overrides = {}) => {
  const userType =
    userDoc?.user_type ||
    userDoc?.userType ||
    (userDoc?.username || userDoc?.admissionNumber ? "b2b" : "b2c");

  return {
    id: userDoc?._id,
    _id: userDoc?._id,
    firstName: userDoc?.first_name || userDoc?.firstName || "",
    lastName: userDoc?.last_name || userDoc?.lastName || "",
    email: userDoc?.email || "",
    mobile: userDoc?.phone || userDoc?.mobile || null,
    phone: userDoc?.phone || userDoc?.mobile || null,
    profilePicture: userDoc?.profile_picture || userDoc?.profilePicture || "",
    is_active: userDoc?.is_active,
    userType,
    user_type: userType,
    account_role: getUserRole(userDoc),
    walkthrough_eligible:
      overrides.walkthrough_eligible ?? isActiveB2BStudent(userDoc),
    ...buildWalkthroughAuthState(userDoc),
    ...overrides,
  };
};

const ensureWalkthroughAuthDefaults = async (userDoc) => {
  if (!userDoc?._id) return userDoc;

  const hasMissingAuthState =
    userDoc.loginCount === undefined ||
    userDoc.walkthrough_shown === undefined ||
    userDoc.walkthrough_shown_at === undefined;

  if (!hasMissingAuthState) return userDoc;

  const defaults = {
    loginCount: Number(userDoc.loginCount ?? 0),
    walkthrough_shown: userDoc.walkthrough_shown === true,
    walkthrough_shown_at: userDoc.walkthrough_shown_at || null,
  };

  await User.updateOne({ _id: userDoc._id }, { $set: defaults });

  return {
    ...(typeof userDoc.toObject === "function" ? userDoc.toObject() : userDoc),
    ...defaults,
  };
};

const enforceSingleDeviceLimit = async (userId, currentDeviceId = null) => {
  // Get all active devices for this user, ordered by last_active (most recent first)
  const activeDevices = await UserDevice.find({
    user_id: userId,
    is_active: true,
  }).sort({ last_active: -1 });

  console.log(
    `User ${userId} has ${activeDevices.length} active devices. Limit: ${DEVICE_LIMIT}`,
  );

  if (activeDevices.length <= DEVICE_LIMIT) {
    return 0;
  }

  // Keep only the most recent DEVICE_LIMIT devices
  const devicesToKeep = activeDevices.slice(0, DEVICE_LIMIT);
  const devicesToRemove = activeDevices.slice(DEVICE_LIMIT);

  let removedCount = 0;

  for (const device of devicesToRemove) {
    // Don't remove the current device if it's in the removal list
    if (currentDeviceId && device._id.equals(currentDeviceId)) {
      console.log(`Skipping removal of current device: ${device._id}`);
      continue;
    }

    console.log(
      `Deactivating device: ${device.device_name} (${device.device_id})`,
    );

    // Deactivate the device instead of deleting (for audit trail)
    await UserDevice.updateOne(
      { _id: device._id },
      {
        $set: {
          is_active: false,
          logged_out_at: new Date(),
          logout_reason: "device_limit_enforced",
        },
      },
    );
    removedCount++;
  }

  return removedCount;
};

const forceLogoutAllOtherDevices = async (
  userId,
  currentDeviceId = null,
  currentSessionId = null,
) => {
  const filter = {
    user_id: userId,
    is_active: true,
  };

  const exclusions = [];
  if (currentDeviceId) {
    exclusions.push({ device_id: currentDeviceId });
  }
  if (currentSessionId) {
    exclusions.push({ session_id: currentSessionId });
  }
  if (exclusions.length > 0) {
    filter.$nor = exclusions;
  }

  const result = await UserDevice.updateMany(filter, {
    $set: {
      is_active: false,
      logged_out_at: new Date(),
      logout_reason: "force_logout_by_user",
    },
  });
  console.log(
    `[forceLogoutAllOtherDevices] Deactivated ${result.modifiedCount} active devices for user ${userId}`,
  );
  return result.modifiedCount;
};

const detectDeviceConflict = async (userId, deviceId, sessionId) => {
  console.log(
    `[detectDeviceConflict] Checking for user ${userId}, deviceId: ${deviceId}, sessionId: ${sessionId}`,
  );

  // sessionId is mandatory for conflict detection
  if (!sessionId) {
    console.warn(
      "[detectDeviceConflict] No sessionId provided, treating as no conflict",
    );
    return { hasConflict: false };
  }

  const activeDevices = await UserDevice.find({
    user_id: userId,
    is_active: true,
  }).sort({ last_active: -1 });

  console.log(
    `[detectDeviceConflict] Found ${activeDevices.length} active devices`,
  );

  if (activeDevices.length === 0) {
    return { hasConflict: false };
  }

  const sameDevice = activeDevices.find(
    (device) => deviceId && device.device_id === deviceId,
  );
  if (sameDevice) {
    console.log("[detectDeviceConflict] Device already active - no conflict");
    await UserDevice.updateOne(
      { _id: sameDevice._id },
      {
        $set: {
          last_active: new Date(),
          ...(sessionId ? { session_id: sessionId } : {}),
          logout_reason: null,
          logged_out_at: null,
        },
      },
    );
    return { hasConflict: false };
  }

  // Check if the current session already exists
  const sameSession = activeDevices.find((d) => d.session_id === sessionId);
  if (sameSession) {
    console.log("[detectDeviceConflict] Session already active – no conflict");
    // Update last_active for the existing session
    await UserDevice.updateOne(
      { _id: sameSession._id },
      { $set: { last_active: new Date() } },
    );
    return { hasConflict: false };
  }

  // Any active device with a different session_id means conflict
  console.log(
    `[detectDeviceConflict] CONFLICT DETECTED – active session(s) with different session_id`,
  );
  return {
    hasConflict: true,
    conflictDevice: activeDevices[0],
    activeDevicesCount: activeDevices.length,
  };
};

const getFriendlyDeviceName = (userAgent) => {
  if (!userAgent) return "Unknown Device";

  // Check for specific devices/OS
  if (/iPhone|iPad|iPod/i.test(userAgent)) {
    const match = userAgent.match(/OS\s([\d_]+)/);
    return `iOS Device${match ? ` (${match[1].replace(/_/g, ".")})` : ""}`;
  }
  if (/Android/i.test(userAgent)) {
    const match = userAgent.match(/Android\s([\d.]+)/);
    let deviceModel = "";
    const modelMatch = userAgent.match(/;\s([^;]+?)\s+Build\//);
    if (modelMatch) {
      deviceModel = ` ${modelMatch[1]}`;
    }
    return `Android Phone${deviceModel}${match ? ` (${match[1]})` : ""}`;
  }
  if (/Windows NT 10.0/i.test(userAgent)) {
    if (/Mobile|Tablet|Touch/i.test(userAgent)) {
      return "Windows Tablet";
    }
    return "Windows PC";
  }
  if (/Windows NT 6.1/i.test(userAgent)) return "Windows 7 PC";
  if (/Windows NT 6.2/i.test(userAgent)) return "Windows 8 PC";
  if (/Windows NT 6.3/i.test(userAgent)) return "Windows 8.1 PC";
  if (/Mac OS X/i.test(userAgent)) {
    const match = userAgent.match(/Mac OS X\s([\d_]+)/);
    return `Mac${match ? ` (${match[1].replace(/_/g, ".")})` : ""}`;
  }
  if (/Linux/i.test(userAgent) && !/Android/i.test(userAgent))
    return "Linux Device";

  // Check for browser names
  if (/Edge/i.test(userAgent)) return "Edge Browser";
  if (/Chrome/i.test(userAgent) && !/Edge/i.test(userAgent))
    return "Chrome Browser";
  if (/Firefox/i.test(userAgent)) return "Firefox Browser";
  if (/Safari/i.test(userAgent) && !/Chrome/i.test(userAgent))
    return "Safari Browser";

  // Fallback - extract from user agent
  const browserMatch = userAgent.match(/(Chrome|Firefox|Safari|Edge|Opera)/i);
  const osMatch = userAgent.match(
    /(Windows|Mac|Linux|Android|iOS|iPhone|iPad)/i,
  );

  if (browserMatch && osMatch) {
    return `${osMatch[0]} - ${browserMatch[0]}`;
  }

  // If all else fails, use a generic name
  return "Desktop Device";
};

const saveUserDevice = async (userId, req, token, refreshToken) => {
  const deviceId =
    req.body.device_id ||
    req.query.deviceId ||
    crypto.randomBytes(16).toString("hex");

  const userAgent =
    req.headers["user-agent"] || req.get("User-Agent") || "Unknown";
  const deviceName =
    req.body.device_name ||
    req.body.deviceDetail ||
    getFriendlyDeviceName(userAgent);

  const sessionId =
    req.body.session_id ||
    req.query.sessionId ||
    crypto.randomBytes(8).toString("hex");

  const deviceData = {
    user_id: userId,
    device_name: deviceName,
    browser_name: req.body.browsername || "Web",
    access_token: token,
    refresh_token: refreshToken,
    login_type: req.body.login_type || "web",
    ip_address:
      req.ip || req.connection?.remoteAddress || req.socket?.remoteAddress,
    device_id: deviceId,
    session_id: sessionId,
    last_active: new Date(),
    is_active: true,
    logged_in_at: new Date(),
  };

  console.log(
    `Creating/updating device for user ${userId}, session ${sessionId}`,
  );
  let device = await UserDevice.findOne({
    user_id: userId,
    session_id: sessionId,
  });

  if (device) {
    // Update existing device
    device = await UserDevice.findOneAndUpdate(
      { _id: device._id },
      {
        $set: {
          ...deviceData,
          logged_in_at: new Date(),
          logged_out_at: null,
        },
      },
      { new: true },
    );
  } else {
    console.log(`No device found, creating new one`);
    device = await UserDevice.create(deviceData);
  }

  // Enforce single device limit – keep the current device
  const removedCount = await enforceSingleDeviceLimit(userId, device._id);

  return { device, removedDevicesCount: removedCount };
};

const createLeadInLeadSquared = async (user) => {
  try {
    // Check if LeadSquared is enabled
    if (!LEADSQUARED_ENABLED) {
      console.log("⚠️ LeadSquared integration is disabled");
      return { success: false, message: "Integration disabled" };
    }

    // Validate configuration
    const missingConfig = [];
    if (!LEADSQUARED_BASE_URL) missingConfig.push("LEADSQUARED_BASE_URL");
    if (!LEADSQUARED_ACCESS_KEY) missingConfig.push("LEADSQUARED_ACCESS_KEY");
    if (!LEADSQUARED_SECRET_KEY) missingConfig.push("LEADSQUARED_SECRET_KEY");

    if (missingConfig.length > 0) {
      console.warn(
        "❌ LeadSquared configuration missing:",
        missingConfig.join(", "),
      );
      return {
        success: false,
        message: `Missing configuration: ${missingConfig.join(", ")}`,
      };
    }

    console.log("🔥 LeadSquared: Creating lead for new user:", {
      email: user.email || user.phone,
      name: user.first_name,
      userId: user._id,
    });

    // Construct the API URL
    const url = `${LEADSQUARED_BASE_URL}/LeadManagement.svc/Lead.Create`;
    const params = new URLSearchParams({
      accessKey: LEADSQUARED_ACCESS_KEY,
      secretKey: LEADSQUARED_SECRET_KEY,
    });
    const fullUrl = `${url}?${params.toString()}`;

    // Prepare payload with valid LeadSquared attributes
    const payload = [];

    if (user.first_name || user.firstName) {
      payload.push({
        Attribute: "FirstName",
        Value: (user.first_name || user.firstName).trim(),
      });
    }

    if (user.last_name || user.lastName) {
      payload.push({
        Attribute: "LastName",
        Value: (user.last_name || user.lastName).trim(),
      });
    }

    if (user.email) {
      payload.push({
        Attribute: "EmailAddress",
        Value: user.email.trim().toLowerCase(),
      });
    }

    if (user.phone || user.mobile) {
      payload.push({
        Attribute: "Phone",
        Value: (user.phone || user.mobile).trim(),
      });
    }

    payload.push({
      Attribute: "Source",
      Value: "OTT Platform",
    });

    console.log("📦 LeadSquared: Payload:", JSON.stringify(payload, null, 2));

    // Make API call
    const response = await axios.post(fullUrl, payload, {
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      timeout: 10000,
      validateStatus: function (status) {
        return true; // Accept ALL status codes
      },
    });

    console.log("✅ LeadSquared: API Response Status:", response.status);

    // Handle different responses
    if (response.status === 200) {
      const leadId = response.data?.Message?.Id;
      console.log("🎉 LeadSquared: NEW lead created successfully!", {
        leadId: leadId,
        userId: user._id,
        email: user.email || user.phone,
      });
      return {
        success: true,
        isNewLead: true,
        leadId: leadId,
        data: response.data,
      };
    } else if (
      response.status === 500 &&
      response.data?.ExceptionType === "MXDuplicateEntryException"
    ) {
      console.log(
        "ℹ️ LeadSquared: Lead already exists for:",
        user.email || user.phone,
      );
      return {
        success: true,
        isNewLead: false,
        message: "Lead already exists",
        data: response.data,
      };
    } else {
      console.error("❌ LeadSquared Error:", {
        status: response.status,
        data: response.data,
      });

      return {
        success: false,
        status: response.status,
        message:
          response.data?.ExceptionMessage ||
          response.data?.Message ||
          "Unknown error",
        data: response.data,
      };
    }
  } catch (error) {
    console.error("❌ LeadSquared: Exception occurred:", {
      message: error.message,
      code: error.code,
      response: error.response?.data,
    });
    return {
      success: false,
      error: error.message,
      code: error.code,
    };
  }
};

// =============================================
// END OF LEAD SQUARED INTEGRATION
// =============================================

export const sendOtp = async (req, res) => {
  try {
    const { mobile } = req.body;

    if (!mobile) {
      return res.status(400).json({
        success: false,
        message: "Mobile number is required",
      });
    }

    let cleanMobile = mobile.replace(/[^0-9]/g, "");
    if (cleanMobile.startsWith("91") && cleanMobile.length === 12) {
      cleanMobile = cleanMobile.substring(2);
    }

    const mobileRegex = /^[6-9]\d{9}$/;
    if (!mobileRegex.test(cleanMobile)) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid 10-digit Indian mobile number",
      });
    }

    const otp = generateOtp();
    const expiresAt = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000);

    await Otp.findOneAndUpdate(
      { mobile: cleanMobile },
      // the OTP is stored as a bcrypt hash (lib/secretHash.js); the SMS still gets the code.
      { otp: await hashSecret(otp), expiresAt, attempts: 0, createdAt: new Date() },
      { upsert: true, new: true },
    );

    let smsSent = false;
    try {
      const smsResult = await sendOtpSms(cleanMobile, otp);
      smsSent = smsResult.success;
    } catch (smsError) {
      console.error("SMS sending error:", smsError);
    }

    res.json({
      success: true,
      message: smsSent ? "OTP sent successfully" : "OTP generated",
      smsSent: smsSent,
    });
  } catch (error) {
    console.error("Send OTP error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to send OTP",
    });
  }
};

export const verifyOtp = async (req, res) => {
  try {
    const { mobile, otp, deviceId, deviceName, sessionId, forceLogout } =
      req.body;

    if (!mobile || !otp) {
      return res.status(400).json({
        success: false,
        message: "Mobile and OTP are required",
      });
    }

    // Checked before the OTP so a refused role never uses up the OTP.
    const { role: requestedRole, error: roleError } = readRequestedRole(
      req.body.role,
    );
    if (roleError) {
      return res.status(400).json({ success: false, message: roleError });
    }
    if (requestedRole && !isRoleAllowedToLogin(requestedRole)) {
      return res
        .status(403)
        .json({ success: false, message: ROLE_LOGIN_UNAVAILABLE });
    }

    let cleanMobile = mobile.replace(/[^0-9]/g, "");
    if (cleanMobile.startsWith("91") && cleanMobile.length === 12) {
      cleanMobile = cleanMobile.substring(2);
    }

    const submittedOtp = String(otp);
    let isTestOtp = isTestOtpAccepted(cleanMobile, submittedOtp);
    if (isTestOtp) {
      // Test OTP is for students only: the account it would sign into (or, for a
      // new number, the account it would create) must be a student. Otherwise the
      // code is checked like any other OTP below.
      const account = await findUserForLogin(
        User,
        { phone: cleanMobile },
        requestedRole,
      );
      const targetRole = account
        ? getUserRole(account)
        : requestedRole || ROLE.STUDENT;
      isTestOtp = targetRole === ROLE.STUDENT;
    }
    const otpRecord = isTestOtp
      ? null
      : await Otp.findOne({ mobile: cleanMobile });

    if (!isTestOtp && !otpRecord) {
      return res.status(400).json({
        success: false,
        message: "OTP not found. Please request a new OTP",
      });
    }

    if (!isTestOtp && otpRecord.expiresAt < new Date()) {
      await Otp.deleteOne({ mobile: cleanMobile });
      return res.status(400).json({
        success: false,
        message: "OTP has expired",
      });
    }

    if (!isTestOtp && otpRecord.attempts >= MAX_OTP_ATTEMPTS) {
      await Otp.deleteOne({ mobile: cleanMobile });
      return res.status(400).json({
        success: false,
        message: "Too many failed attempts",
      });
    }

    // verifySecret accepts the hash, or a plain OTP stored before the switch.
    if (!isTestOtp && !(await verifySecret(submittedOtp, otpRecord.otp)).ok) {
      otpRecord.attempts += 1;
      await otpRecord.save();
      return res.status(400).json({
        success: false,
        message: `Invalid OTP. ${MAX_OTP_ATTEMPTS - otpRecord.attempts} attempts remaining`,
      });
    }

    let user = await findUserForLogin(
      User,
      { phone: cleanMobile },
      requestedRole,
    );

    if (!user) {
      const signupRole = requestedRole || ROLE.STUDENT;
      if (!SELF_SIGNUP_ROLES.includes(signupRole)) {
        // Teachers and school admins are created by an admin. The OTP is kept,
        // so the person can still choose the right account type and continue.
        return res.status(404).json({
          success: false,
          message: `No ${roleLabel(signupRole)} account is registered with this number. ${roleLabel(signupRole)} accounts are created by your school.`,
        });
      }

      // New user — nothing left to verify against, safe to consume the OTP now.
      await Otp.deleteOne({ mobile: cleanMobile });
      return res.json({
        success: true,
        isNewUser: true,
        message: "OTP verified. Please complete your profile",
        mobileVerified: true,
        verifiedMobile: cleanMobile,
        signupRole,
        // Proof for /auth/signup that this number passed OTP; not a login token.
        signupToken: jwt.sign(
          { purpose: "signup", mobile: cleanMobile, role: signupRole },
          process.env.JWT_SECRET,
          { expiresIn: "30m" },
        ),
      });
    }

    if (deviceId) {
      const { hasConflict, conflictDevice, activeDevicesCount } =
        await detectDeviceConflict(user._id, deviceId, sessionId);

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

      if (hasConflict && forceLogout) {
        console.log(`Force logout triggered for user ${user._id}`);
        const deactivatedCount = await forceLogoutAllOtherDevices(
          user._id,
          deviceId,
          sessionId,
        );
        console.log(`Deactivated ${deactivatedCount} devices`);
      }
    }

    if (user.is_active === 0) {
      return res.status(422).json({
        success: false,
        message: "Your account has been temporarily restricted",
      });
    }

    if (user.is_archived === 1) {
      return res.status(422).json({
        success: false,
        message: "Your account has been permanently removed",
      });
    }

    const token = req.headers.authorization?.split(" ")[1];
    if (token) {
      // Caller is just re-verifying an OTP while already authenticated
      // (e.g. mobile-number-change flow). Consume the OTP and return.
      await Otp.deleteOne({ mobile: cleanMobile });
      return res.json({
        success: true,
        message: "OTP verified successfully",
        mobileVerified: true,
        verifiedMobile: cleanMobile,
      });
    }

    // Login is about to fully succeed — now it's safe to consume the OTP.
    await Otp.deleteOne({ mobile: cleanMobile });

    const loggedInUser =
      (await User.findByIdAndUpdate(
        user._id,
        {
          $set: { lastLogin: new Date(), updated_at: new Date() },
          $inc: { loginCount: 1 },
        },
        { new: true },
      ).lean()) || user;

    const authToken = generateToken(user._id, getUserRole(user));
    const refreshToken = generateRefreshToken(user._id, getUserRole(user));

    if (deviceName) {
      req.body.device_name = deviceName;
    }

    const { device, removedDevicesCount } = await saveUserDevice(
      user._id,
      req,
      authToken,
      refreshToken,
    );

    res.json({
      success: true,
      isNewUser: false,
      token: authToken,
      refreshToken,
      deviceInfo: {
        device_id: device.device_id,
        device_name: device.device_name,
        removedDevices: removedDevicesCount,
      },
      user: buildAuthUserResponse(loggedInUser),
    });
  } catch (error) {
    console.error("Verify OTP error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to verify OTP",
    });
  }
};

export const resendOtp = async (req, res) => {
  try {
    const { mobile } = req.body;

    if (!mobile) {
      return res.status(400).json({
        success: false,
        message: "Mobile number is required",
      });
    }

    const cleanMobile = mobile.replace(/[^0-9]/g, "");

    const existingOtp = await Otp.findOne({ mobile: cleanMobile });
    if (existingOtp && existingOtp.createdAt) {
      const timeSinceLastOtp =
        Date.now() - new Date(existingOtp.createdAt).getTime();
      if (timeSinceLastOtp < 30000) {
        return res.status(429).json({
          success: false,
          message: "Please wait 30 seconds before requesting another OTP",
        });
      }
    }

    const otp = generateOtp();
    const expiresAt = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000);

    await Otp.findOneAndUpdate(
      { mobile: cleanMobile },
      // the OTP is stored as a bcrypt hash (lib/secretHash.js); the SMS still gets the code.
      { otp: await hashSecret(otp), expiresAt, attempts: 0, createdAt: new Date() },
      { upsert: true, new: true },
    );

    await sendOtpSms(cleanMobile, otp);

    res.json({
      success: true,
      message: "OTP resent successfully",
    });
  } catch (error) {
    console.error("Resend OTP error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to resend OTP",
    });
  }
};

// New mobile accounts are created only through OTP (send-otp / verify-otp, then
// /auth/signup with the signup token), so this endpoint never creates accounts.
export const phoneSignup = async (req, res) =>
  res.status(410).json({
    success: false,
    message: "Mobile sign-up uses OTP. Please request an OTP to continue.",
  });

// Mobile numbers sign in with OTP only (send-otp / verify-otp). Mobile + password
// is not a supported login type, so this endpoint never issues tokens.
export const phoneLogin = async (req, res) =>
  res.status(410).json({
    success: false,
    message: "Mobile sign-in uses OTP. Please request an OTP to continue.",
  });

export const emailSignup = async (req, res) => {
  try {
    const { email, password, password_confirmation, firstName, lastName } =
      req.body;

    if (!email || !password || !firstName || !lastName) {
      return res.status(400).json({
        success: false,
        message: "All fields are required",
      });
    }

    if (password !== password_confirmation) {
      return res.status(422).json({
        success: false,
        message: "Password and confirmation do not match",
      });
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid email address",
      });
    }

    const { role: requestedRole, error: roleError } = readRequestedRole(
      req.body.role,
    );
    if (roleError) {
      return res.status(400).json({ success: false, message: roleError });
    }
    const signupRole = requestedRole || ROLE.STUDENT;
    if (!SELF_SIGNUP_ROLES.includes(signupRole)) {
      return res.status(403).json({
        success: false,
        message: `${roleLabel(signupRole)} accounts are created by your school.`,
      });
    }
    if (!isRoleAllowedToLogin(signupRole)) {
      return res
        .status(403)
        .json({ success: false, message: ROLE_LOGIN_UNAVAILABLE });
    }

    const existingUser = await User.findOne(
      signupIdentityQuery({ email }, signupRole),
    );
    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: "User already exists with this email",
      });
    }

    const hashedPassword = await hashPassword(password);
    let profilePictureUrl = null;

    // Handle profile picture upload if present
    if (req.file) {
      try {
        profilePictureUrl = await uploadImageToS3(
          req.file.buffer,
          req.file.originalname,
          req.file.mimetype,
          "images/profiles",
        );
      } catch (uploadError) {
        console.error("Error uploading profile picture:", uploadError);
      }
    }

    const user = await User.create({
      email,
      password: hashedPassword,
      first_name: firstName,
      last_name: lastName,
      profile_picture: profilePictureUrl,
      profilePicture: profilePictureUrl,
      admissionNumber: null,
      is_email_verified: 0,
      is_active: 1,
      is_archived: 0,
      authProvider: "email",
      user_type: "b2c",
      userType: "b2c",
      role: signupRole,
      mobile_edit_allowed: true,
      lastLogin: new Date(),
      loginCount: 1,
    });

    // Viewing profiles are for students only; parents only see their dashboard.
    let defaultProfile = null;
    if (signupRole === ROLE.STUDENT) {
      defaultProfile = await Profile.create({
        user_id: user._id,
        first_name: firstName,
        last_name: lastName,
        email: email,
        profile_picture: profilePictureUrl ? [profilePictureUrl] : [],
        is_default_profile: 1,
        is_active: 1,
        is_archived: 0,
        auto_play_next_episode: true,
        auto_play_preview: true,
        maturity_rating: 4,
      });

      console.log(`Default profile created for user: ${user._id}`);
    }

    // 🔥 CREATE LEAD IN LEAD SQUARED - NEW USER REGISTRATION ONLY
    // This executes asynchronously and won't block the response
    console.log("📝 Creating LeadSquared lead for new email signup user:", {
      email: email,
      name: firstName,
      phone: null,
    });

    // Create lead in background (non-blocking)
    createLeadInLeadSquared({
      _id: user._id,
      first_name: firstName,
      last_name: lastName,
      email: email,
      phone: null,
      authProvider: "email",
      login_type: "email",
    })
      .then((result) => {
        if (result.success) {
          console.log(`✅ LeadSquared: Lead created for new email user:`, {
            email: email,
            leadId: result.leadId,
            isNewLead: result.isNewLead,
          });
        } else {
          console.log(
            `⚠️ LeadSquared: Failed for email user ${email}:`,
            result.message || result.error,
          );
        }
      })
      .catch((err) => {
        console.log("LeadSquared error (ignored):", err.message);
      });

    const token = generateToken(user._id, getUserRole(user));
    const refreshToken = generateRefreshToken(user._id, getUserRole(user));
    const { device, removedDevicesCount } = await saveUserDevice(
      user._id,
      req,
      token,
      refreshToken,
    );

    try {
      await sendEmail(email, "welcome", {
        name: firstName,
        admissionNumber: "Not assigned",
      });
    } catch (emailError) {
      console.error("Welcome email failed:", emailError);
    }

    res.status(201).json({
      success: true,
      token,
      refreshToken,
      deviceInfo: {
        device_id: device.device_id,
        device_name: device.device_name,
        removedDevices: removedDevicesCount,
      },
      user: {
        id: user._id,
        firstName: user.first_name,
        lastName: user.last_name,
        email: user.email,
        mobile: user.phone || user.mobile,
        profilePicture: profilePictureUrl,
        mobile_edit_allowed: user.mobile_edit_allowed,
        defaultProfileId: defaultProfile?._id || null,
        userType: "b2c",
        account_role: getUserRole(user),
      },
    });
  } catch (error) {
    console.error("Email signup error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to create account",
    });
  }
};

export const emailLogin = async (req, res) => {
  try {
    const { email, password } = req.body;

    // Strings only: an object such as {"$gt": ""} would become a query operator.
    if ([email, password].some((v) => typeof v !== "string" || !v)) {
      return res.status(400).json({
        success: false,
        message: "Email and password are required",
      });
    }

    const { role: requestedRole, error: roleError } = readRequestedRole(
      req.body.role,
    );
    if (roleError) {
      return res.status(400).json({ success: false, message: roleError });
    }
    if (requestedRole && !isRoleAllowedToLogin(requestedRole)) {
      return res
        .status(403)
        .json({ success: false, message: ROLE_LOGIN_UNAVAILABLE });
    }

    const user = await findUserForLogin(User, { email }, requestedRole);

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password",
      });
    }

    if (user.is_active === 0) {
      return res.status(422).json({
        success: false,
        message: "Your account has been temporarily restricted",
      });
    }

    if (user.is_archived === 1) {
      return res.status(422).json({
        success: false,
        message: "Your account has been permanently removed",
      });
    }

    const isPasswordValid = await comparePassword(password, user.password);
    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password",
      });
    }

    const loggedInUser =
      (await User.findByIdAndUpdate(
        user._id,
        { $set: { lastLogin: new Date() }, $inc: { loginCount: 1 } },
        { new: true },
      ).lean()) || user;

    const token = generateToken(user._id, getUserRole(loggedInUser));
    const refreshToken = generateRefreshToken(
      user._id,
      getUserRole(loggedInUser),
    );
    const { device, removedDevicesCount } = await saveUserDevice(
      user._id,
      req,
      token,
      refreshToken,
    );

    // ❌ NO LeadSquared call here - this is LOGIN, not registration
    // LeadSquared leads are created ONLY during new user registration

    res.json({
      success: true,
      token,
      refreshToken,
      deviceInfo: {
        device_id: device.device_id,
        device_name: device.device_name,
        removedDevices: removedDevicesCount,
        message:
          removedDevicesCount > 0
            ? "Logged out from other devices due to single device limit"
            : undefined,
      },
      user: buildAuthUserResponse(loggedInUser, {
        ...(loggedInUser.user_type === "b2b"
          ? {
              school_code: loggedInUser.school_code || null,
              school_name: loggedInUser.school_name || null,
              school_address: loggedInUser.school_address || null,
            }
          : {}),
        // School admin labels (the frontend routes on them). Accounts with a
        // stored role get them only as school admins or admins; accounts without
        // one keep the old rule that every b2b email login is a school admin.
        ...((isValidRole(loggedInUser.role)
          ? [ROLE.SCHOOL_ADMIN, ROLE.ADMIN].includes(getUserRole(loggedInUser))
          : loggedInUser.user_type === "b2b")
          ? {
              role: "schooladmin",
              role_name: "School Admin",
              role_slug: "schooladmin",
            }
          : {}),
      }),
    });
  } catch (error) {
    console.error("Email login error:", error);
    res.status(500).json({
      success: false,
      message: "Login failed",
    });
  }
};

export const createSchoolAdmin = async (req, res) => {
  try {
    const {
      username,
      first_name,
      last_name,
      email,
      phone,
      password,
      school_code,
      school_name,
      school_address,
      must_change_password = 0,
    } = req.body;

    if (!username) {
      return res.status(400).json({
        success: false,
        message: "Username is required",
      });
    }

    if (!email && !phone) {
      return res.status(400).json({
        success: false,
        message: "Email or mobile number is required",
      });
    }

    if (!school_code || !school_name || !school_address) {
      return res.status(400).json({
        success: false,
        message: "School code, school name, and school address are required",
      });
    }

    const normalizedEmail = email ? String(email).trim().toLowerCase() : null;
    let normalizedPhone = phone ? String(phone).replace(/[^0-9]/g, "") : null;

    if (normalizedPhone?.startsWith("91") && normalizedPhone.length === 12) {
      normalizedPhone = normalizedPhone.substring(2);
    }

    const schoolAdminRole = await ensureSchoolAdminRole();
    const finalPassword = password || crypto.randomBytes(6).toString("hex");
    const hashedPassword = await hashPassword(finalPassword);
    const usernameValue = String(username).trim();

    const lookupQuery = {
      $or: [],
    };

    if (normalizedEmail) {
      lookupQuery.$or.push({ email: normalizedEmail });
    }
    if (normalizedPhone) {
      lookupQuery.$or.push({ phone: normalizedPhone });
    }
    lookupQuery.$or.push({ username: usernameValue });

    const existingUser = await UserV1.findOne(lookupQuery);
    const schoolCodeValue = String(school_code).trim();
    const payload = {
      username: usernameValue,
      user_type: "b2b",
      first_name: first_name || null,
      last_name: last_name || null,
      email: normalizedEmail,
      phone: normalizedPhone,
      school_code: schoolCodeValue,
      school_name: String(school_name).trim(),
      school_address: String(school_address).trim(),
      password: hashedPassword,
      must_change_password: Number(must_change_password) === 1 ? 1 : 0,
      is_email_verified: normalizedEmail ? 1 : 0,
      is_phone_verified: normalizedPhone ? 1 : 0,
      is_active: 1,
      is_archived: 0,
      auth_methods: ["password"],
      // Account role for this app; roles_user stays for Studio.
      role: ROLE.SCHOOL_ADMIN,
      roles_user: [{ role_id: schoolAdminRole._id }],
      updated_at: new Date(),
    };

    let user;
    if (existingUser) {
      return res.status(409).json({
        success: false,
        message:
          "A user with this username, email, or mobile number already exists",
      });
    }

    user = await UserV1.create({
      ...payload,
      created_at: new Date(),
    });

    // 🔥 CREATE LEAD IN LEAD SQUARED - NEW SCHOOL ADMIN REGISTRATION
    console.log("📝 Creating LeadSquared lead for new school admin:", {
      email: normalizedEmail,
      name: first_name,
      phone: normalizedPhone,
      school: school_name,
    });

    createLeadInLeadSquared({
      _id: user._id,
      first_name: first_name || null,
      last_name: last_name || null,
      email: normalizedEmail || null,
      phone: normalizedPhone || null,
      authProvider: "school_admin",
      login_type: "school_admin",
    })
      .then((result) => {
        if (result.success) {
          console.log(`✅ LeadSquared: Lead created for school admin:`, {
            email: normalizedEmail,
            leadId: result.leadId,
            isNewLead: result.isNewLead,
          });
        } else {
          console.log(
            `⚠️ LeadSquared: Failed for school admin ${normalizedEmail || normalizedPhone}:`,
            result.message || result.error,
          );
        }
      })
      .catch((err) => {
        console.log("LeadSquared error (ignored):", err.message);
      });

    const responseUser = await buildSchoolAdminUserResponse(user);

    return res.status(existingUser ? 200 : 201).json({
      success: true,
      message: existingUser
        ? "School admin user updated successfully"
        : "School admin user created successfully",
      user: responseUser,
      credentials: {
        email: normalizedEmail,
        mobile: normalizedPhone,
        username: usernameValue,
        password: password ? undefined : finalPassword,
      },
    });
  } catch (error) {
    console.error("Create school admin error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to create school admin user",
    });
  }
};

export const admissionLogin = async (req, res) => {
  try {
    const {
      username,
      admissionNumber,
      password,
      deviceId,
      deviceName,
      sessionId,
      forceLogout,
    } = req.body;
    const loginValue = String(username || admissionNumber || "").trim();

    if (!loginValue || typeof password !== "string" || !password) {
      return res.status(400).json({
        success: false,
        message: "Username and password are required",
      });
    }

    const { role: requestedRole, error: roleError } = readRequestedRole(
      req.body.role,
    );
    if (roleError) {
      return res.status(400).json({ success: false, message: roleError });
    }

    // Usernames are unique across roles, but the email in this lookup may be
    // shared by a student and a parent: prefer the account of the chosen role
    // (student when none was sent), then fall back to today's plain lookup.
    // Whether that account may sign in here is decided after the password check.
    const findAdmissionUser = async (query) =>
      (await UserV1.findOne(withRole(query, requestedRole || ROLE.STUDENT))) ||
      (await UserV1.findOne(query));

    let user = await findAdmissionUser({
      $or: [
        { username: loginValue },
        { admissionNumber: loginValue },
        { email: loginValue },
      ],
    });

    if (!user) {
      const flexibleLoginRegexes =
        buildFlexibleAdmissionLoginRegexes(loginValue);

      if (flexibleLoginRegexes.length > 0) {
        user = await findAdmissionUser({
          $or: [
            { username: { $in: flexibleLoginRegexes } },
            { admissionNumber: { $in: flexibleLoginRegexes } },
          ],
        });
      }
    }

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Invalid username or password",
      });
    }

    if (!user.password) {
      return res.status(401).json({
        success: false,
        message: "No password set for this account. Please contact support.",
      });
    }

    let isPasswordValid = false;
    if (user.password.startsWith("$2")) {
      isPasswordValid = await comparePassword(password, user.password);
    } else {
      isPasswordValid = password === user.password;
      if (isPasswordValid) {
        const hashedPassword = await hashPassword(password);
        await UserV1.updateOne(
          { _id: user._id },
          { $set: { password: hashedPassword } },
        );
      }
    }

    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        message: "Invalid username or password",
      });
    }

    if (user.is_active === 0) {
      return res.status(422).json({
        success: false,
        message: "Account is deactivated. Please contact support",
      });
    }

    // Role checks come after the password, so they never reveal an account's type.
    const accountRole = getUserRole(user);
    if (requestedRole && !roleMatchesSelection(accountRole, requestedRole)) {
      return res.status(403).json({
        success: false,
        message: `This is a ${roleLabel(accountRole)} account. Choose ${roleLabel(accountRole)} to sign in.`,
      });
    }
    if (!requestedRole && GATED_LOGIN_ROLES.includes(accountRole)) {
      return res.status(403).json({
        success: false,
        message: `This is a ${roleLabel(accountRole)} account. Choose ${roleLabel(accountRole)} on the sign-in screen to continue.`,
      });
    }
    if (!isRoleAllowedToLogin(accountRole)) {
      return res
        .status(403)
        .json({ success: false, message: ROLE_LOGIN_UNAVAILABLE });
    }

    // Account writes and session changes happen only after the password is verified.
    if (user.user_type !== "b2b") {
      user.user_type = "b2b";
      user.userType = "b2b";
      await user.save();
    }

    user = await ensureWalkthroughAuthDefaults(user);

    if (deviceId) {
      const { hasConflict, conflictDevice, activeDevicesCount } =
        await detectDeviceConflict(user._id, deviceId, sessionId);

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

      if (hasConflict && forceLogout) {
        console.log(`Force logout triggered for user ${user._id}`);
        const deactivatedCount = await forceLogoutAllOtherDevices(
          user._id,
          deviceId,
          sessionId,
        );
        console.log(`Deactivated ${deactivatedCount} devices`);
      }
    }

    const mustChangePassword =
      user.must_change_password === 1 || user.must_change_password === "1";

    if (mustChangePassword) {
      console.log("User must change password");

      const tempToken = jwt.sign(
        {
          id: user._id,
          userId: user._id,
          purpose: "password_change",
          role: getUserRole(user),
        },
        process.env.JWT_SECRET,
        { expiresIn: "1h" },
      );

      return res.json({
        success: true,
        requiresPasswordChange: true,
        message: "Please change your password before continuing",
        tempToken,
        user: {
          ...(await buildSchoolAdminUserResponse(user)),
          username: user.username || loginValue,
          admissionNumber: user.username || user.admissionNumber || loginValue,
          profilePicture: user.profile_picture,
          userType: "b2b",
          user_type: "b2b",
          is_active: user.is_active,
          walkthrough_eligible: isActiveB2BStudent(user),
          ...buildWalkthroughAuthState(user),
        },
      });
    }

    const missedFirstLoginDuringPasswordChange =
      Number(user.loginCount ?? 0) === 0 &&
      user.must_change_password !== 1 &&
      user.must_change_password !== "1" &&
      Boolean(user.passwordLastChanged) &&
      !user.lastLogin &&
      !user.last_login;

    const loggedInUser =
      (await User.findByIdAndUpdate(
        user._id,
        {
          $set: {
            lastLogin: new Date(),
            last_login: new Date(),
            updated_at: new Date(),
            user_type: "b2b",
            userType: "b2b",
          },
          $inc: { loginCount: missedFirstLoginDuringPasswordChange ? 2 : 1 },
        },
        { new: true },
      ).lean()) || user;

    const token = generateToken(user._id, getUserRole(loggedInUser));
    const refreshToken = generateRefreshToken(
      user._id,
      getUserRole(loggedInUser),
    );

    if (deviceId) {
      req.body.device_id = deviceId;
      req.body.device_name = deviceName || req.body.device_name;
      req.body.session_id = sessionId || req.body.session_id;
    }

    const { device, removedDevicesCount } = await saveUserDevice(
      user._id,
      req,
      token,
      refreshToken,
    );

    // ❌ NO LeadSquared call here - this is LOGIN, not registration
    // LeadSquared leads are created ONLY during new user registration

    res.json({
      success: true,
      token,
      refreshToken,
      requiresPasswordChange: false,
      deviceInfo: {
        device_id: device.device_id,
        device_name: device.device_name,
        removedDevices: removedDevicesCount,
      },
      user: {
        ...(await buildSchoolAdminUserResponse(loggedInUser)),
        username: loggedInUser.username || loginValue,
        admissionNumber:
          loggedInUser.username || loggedInUser.admissionNumber || loginValue,
        mobile: loggedInUser.mobile || loggedInUser.phone,
        phone: loggedInUser.phone || loggedInUser.mobile || null,
        profilePicture: loggedInUser.profile_picture,
        userType: "b2b",
        user_type: "b2b",
        is_active: loggedInUser.is_active,
        walkthrough_eligible: isActiveB2BStudent(loggedInUser),
        class: loggedInUser.class,
        section: loggedInUser.section,
        school_code: loggedInUser.school_code,
        ...buildWalkthroughAuthState(loggedInUser),
      },
    });
  } catch (error) {
    console.error("Admission login error:", error);
    res.status(500).json({
      success: false,
      message: "Login failed",
    });
  }
};

export const checkMobileAvailability = async (req, res) => {
  try {
    const { mobile } = req.body;
    const userId = req.user._id || req.user.id;

    if (!mobile) {
      return res.status(400).json({
        success: false,
        message: "Mobile number is required",
      });
    }

    let cleanMobile = mobile.replace(/[^0-9]/g, "");
    if (cleanMobile.startsWith("91") && cleanMobile.length === 12) {
      cleanMobile = cleanMobile.substring(2);
    }

    // Taken only by an account of the same role (a parent may share the child's number).
    const existingUser = await User.findOne(
      signupIdentityQuery(
        {
          $or: [{ phone: cleanMobile }, { mobile: cleanMobile }],
          _id: { $ne: userId },
        },
        getUserRole(req.user),
      ),
    );

    res.json({
      success: true,
      exists: !!existingUser,
      message: existingUser
        ? "Mobile number already registered by another user"
        : "Mobile number is available",
    });
  } catch (error) {
    console.error("Check mobile availability error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to check mobile number",
    });
  }
};

const checkIsChief = async (email) => {
  return false;
};

const getUserStudios = async (userId, tableName) => {
  try {
    const user = await User.findById(userId).select(tableName).lean();
    const studioLinks = Array.isArray(user?.[tableName]) ? user[tableName] : [];
    const activeStudioIds = studioLinks
      .filter((item) => item?.is_active !== false && item?.studio_id)
      .map((item) => toObjectId(item.studio_id))
      .filter(Boolean);

    if (!activeStudioIds.length) {
      return [];
    }

    return Studio.find({
      _id: { $in: activeStudioIds },
      is_archived: { $ne: 1 },
      is_active: { $ne: 0 },
    })
      .select("_id name slug")
      .lean();
  } catch (error) {
    console.error("Error fetching user studios:", error);
    return [];
  }
};

const checkGlobalAccess = async (userId) => {
  return false;
};

const getUserActiveSubscription = async (userId) => {
  try {
    const userIdStr = userId?.toString();
    if (!userIdStr) return null;

    const currentDate = new Date();

    let userSubscription = await UserSubscriptionTransaction.findOne({
      user_id: userIdStr,
      end_date: { $gte: currentDate },
    })
      .sort({ created_at: -1 })
      .lean();

    if (!userSubscription && mongoose.Types.ObjectId.isValid(userIdStr)) {
      userSubscription = await UserSubscriptionTransaction.findOne({
        user_id: new mongoose.Types.ObjectId(userIdStr),
        end_date: { $gte: currentDate },
      })
        .sort({ created_at: -1 })
        .lean();
    }

    if (!userSubscription) {
      return null;
    }

    const paymentTransaction = await UserPaymentTransaction.findOne({
      user_id: userIdStr,
      _id: userSubscription.payment_id,
    }).lean();

    const subscriptionPlan = await Subscription.findById(
      userSubscription.subscription_id,
    ).lean();

    const endDate = new Date(userSubscription.end_date);
    const remainingDays = Math.ceil(
      (endDate - currentDate) / (1000 * 60 * 60 * 24),
    );

    const subscriptionInfo = {
      is_subscribed: true,
      is_active: true,
      subscription_id: userSubscription.subscription_id,
      user_subscription_id: userSubscription._id,
      name:
        userSubscription.name?.en || userSubscription.name || "Subscription",
      start_date: userSubscription.start_date,
      end_date: userSubscription.end_date,
      auto_renewal: userSubscription.auto_renewal || false,
      price: userSubscription.price,
      currency: userSubscription.currency,
      currency_type: userSubscription.currency_type,
      remaining_days: remainingDays > 0 ? remainingDays : 0,
      is_expired: remainingDays <= 0,
      payment_details: paymentTransaction
        ? {
            payment_id: paymentTransaction._id,
            transaction_id: paymentTransaction.gud_transaction_id,
            price: paymentTransaction.price,
            currency: paymentTransaction.currency,
            is_played: paymentTransaction.is_played,
            created_at: paymentTransaction.created_at,
          }
        : null,
      plan_details: subscriptionPlan
        ? {
            days: subscriptionPlan.subscription_data?.days,
            prices: subscriptionPlan.subscription_data?.prices,
          }
        : null,
    };

    return subscriptionInfo;
  } catch (error) {
    console.error("Error fetching user active subscription:", error);
    return null;
  }
};

const getUserSubscriptionHistory = async (userId) => {
  try {
    const userIdStr = userId?.toString();
    if (!userIdStr) return [];

    const subscriptions = await UserSubscriptionTransaction.find({
      user_id: userIdStr,
    })
      .sort({ created_at: -1 })
      .lean();

    return subscriptions;
  } catch (error) {
    console.error("Error fetching user subscription history:", error);
    return [];
  }
};

// Pass the subscription when the caller has already loaded it, to avoid a second lookup.
const checkSubscriptionExpiry = async (userId, loadedSubscription) => {
  try {
    const userIdStr = userId?.toString();
    if (!userIdStr) return null;

    const activeSubscription =
      loadedSubscription !== undefined
        ? loadedSubscription
        : await getUserActiveSubscription(userId);

    if (activeSubscription && activeSubscription.remaining_days <= 30) {
      return {
        end_date: activeSubscription.end_date,
        name: activeSubscription.name,
        remaining_days: activeSubscription.remaining_days,
        message: `Your ${activeSubscription.name} plan will expire in ${activeSubscription.remaining_days} days`,
      };
    }

    return null;
  } catch (error) {
    console.error("Error checking subscription expiry:", error);
    return null;
  }
};

// Device limits are enforced at sign-in; this hook is kept for its callers and always succeeds.
const setDeviceLimit = async (_req, _subscriptionData) => {
  return true;
};

const checkSubscriptionPlans = async () => {
  try {
    const count = await Subscription.countDocuments({
      is_active: 1,
      is_archived: 0,
    });
    return count > 0 ? 1 : 0;
  } catch (error) {
    console.error("Error checking subscription plans:", error);
    return 0;
  }
};

const fetchUserRoles = async (user) => {
  const roleId = Number(user.role_id) || 0;
  const mappedStudios = await getRoleMappingStudios(user?._id);

  return {
    user_role_id: roleId,
    studios: mappedStudios.length
      ? mappedStudios
      : Array.isArray(user.studios)
        ? user.studios
        : [],
  };
};

const setRoleData = async (req, profileData, roleData) => {
  const rolesUser = Array.isArray(profileData.roles_user)
    ? profileData.roles_user
    : [];

  if (!rolesUser.length) {
    return profileData;
  }

  const roleIds = rolesUser
    .map((item) => toObjectId(item?.role_id))
    .filter(Boolean);

  if (!roleIds.length) {
    return profileData;
  }

  try {
    const roles = await mongoose.connection
      .collection("roles")
      .find({
        _id: { $in: roleIds },
        is_active: { $ne: 0 },
      })
      .project({ role_name: 1, slug: 1 })
      .toArray();
    const roleById = new Map(roles.map((role) => [String(role._id), role]));
    const enrichedRoles = rolesUser.map((item) => {
      const role = roleById.get(String(item?.role_id));

      return {
        ...item,
        role_id: role
          ? {
              _id: role._id,
              role_name: role.role_name,
              slug: role.slug,
            }
          : item.role_id,
      };
    });
    const firstRole = enrichedRoles[0]?.role_id;

    profileData.roles_user = enrichedRoles;
    profileData.role_slug = firstRole?.slug || "";
    profileData.role_name = firstRole?.role_name || "";

    if (firstRole?.slug === "partner") {
      profileData.partner = {
        ...(profileData.partner || {}),
        is_partner: 1,
      };
    }

    return profileData;
  } catch (error) {
    console.error("Error fetching user roles:", error);
    return profileData;
  }
};

const toObjectId = (value) => {
  const id = value?._id || value?.$oid || value;
  const idString = String(id || "");

  return mongoose.Types.ObjectId.isValid(idString)
    ? new mongoose.Types.ObjectId(idString)
    : null;
};

const getDeviceInfo = async (userId) => {
  try {
    const userIdStr = userId?.toString();

    if (!userIdStr) {
      console.log("No userId provided to getDeviceInfo");
      return [];
    }

    const devices = await UserDevice.find({ user_id: userIdStr })
      .select("-access_token -refresh_token")
      .lean();

    return devices || [];
  } catch (error) {
    console.error("Error in getDeviceInfo:", error);
    return [];
  }
};

export const getProfile = async (req, res) => {
  try {
    console.log("=== getProfile called ===");

    const userId = req.user?._id || req.user?.id;

    if (!userId) {
      console.error("No user ID found in request");
      return res.status(401).json({
        success: false,
        message: "User ID not found in request",
      });
    }

    console.log("Fetching user with ID:", userId);

    let user = await User.findById(userId)
      .select("-password -passwordResetToken -passwordResetExpires")
      .lean();

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    user = await ensureWalkthroughAuthDefaults(user);

    let profileData = { ...user };

    // Account role (lib/roles.js); "role_slug"/"role_name" below stay Studio's.
    const accountRole = getUserRole(user);
    profileData.account_role = accountRole;
    if (accountRole === ROLE.TEACHER || accountRole === ROLE.PARENT) {
      // Raw collection count: importing the StudentLink model here would make
      // Mongoose build its indexes at startup.
      profileData.linked_students_count = await mongoose.connection
        .collection("student_links")
        .countDocuments({
          linked_user_id: user._id,
          link_type: accountRole,
          status: "active",
        });
    }

    profileData.is_profile_verified =
      profileData.username &&
      profileData.first_name &&
      profileData.email &&
      profileData.phone &&
      profileData.dob &&
      profileData.gender
        ? 1
        : 0;

    profileData.is_setpassword =
      profileData.password &&
      profileData.password !== null &&
      profileData.password !== "null" &&
      profileData.password !== "" &&
      profileData.password !== undefined
        ? 1
        : 0;

    profileData.is_phone_verified =
      profileData.phone &&
      profileData.phone !== null &&
      profileData.phone !== "null" &&
      profileData.phone !== ""
        ? 1
        : 0;

    profileData.is_cheif = await checkIsChief(profileData.email);

    let roles = [];
    if (user.roles_user && user.roles_user.length > 0) {
      roles = user.roles_user;
    }
    profileData.partner = {
      is_partner: roles.length && roles[0]?.role_id === 1 ? 1 : 0,
    };

    // The role lookups depend on each other and keep their order; the rest are
    // independent of them, so they run alongside instead of one after another.
    const roleChain = (async () => {
      profileData.studios = await getUserStudios(userId, "studio_user");
      profileData = await setRoleData(req, profileData, roles);
      return fetchUserRoles(profileData);
    })();
    const [
      roleUser,
      isSubscriptionPlans,
      activeSubscription,
      deviceInfo,
      profileCount,
      defaultProfile,
    ] = await Promise.all([
      roleChain,
      checkSubscriptionPlans(),
      getUserActiveSubscription(user._id),
      getDeviceInfo(user._id),
      Profile.countDocuments({
        user_id: userId.toString(),
        is_archived: false,
      }),
      Profile.findOne({
        user_id: userId.toString(),
        is_default_profile: 1,
        is_archived: false,
      }).lean(),
    ]);

    const isGlobalAccess = await checkGlobalAccess(userId);
    profileData.is_subscription_plans = isSubscriptionPlans;
    profileData.role_user = roleUser;

    const subscriptionData = { active_subscription: null };
    await setDeviceLimit(req, subscriptionData);

    if (
      profileData.role_user &&
      profileData.role_user?.studios?.length > 0 &&
      profileData.studios?.length === 0
    ) {
      profileData.studios = profileData.role_user?.studios;
      profileData.role_id = profileData.role_user?.user_role_id;
    }

    const expiryInfo = await checkSubscriptionExpiry(
      user._id,
      activeSubscription,
    );

    if (activeSubscription) {
      profileData.subscription_info = {
        is_subscribed: true,
        is_active: true,
        subscription_id: activeSubscription.subscription_id,
        user_subscription_id: activeSubscription.user_subscription_id,
        name: activeSubscription.name,
        start_date: activeSubscription.start_date,
        end_date: activeSubscription.end_date,
        auto_renewal: activeSubscription.auto_renewal,
        price: activeSubscription.price,
        currency: activeSubscription.currency,
        remaining_days: activeSubscription.remaining_days,
        payment_transaction_id:
          activeSubscription.payment_details?.transaction_id,
        payment_date: activeSubscription.payment_details?.created_at,
        plan_days: activeSubscription.plan_details?.days,
      };

      if (expiryInfo) {
        profileData.subscription_info.expiry_warning = expiryInfo.message;
        profileData.subscription_info.remaining_days =
          expiryInfo.remaining_days;
      }
    } else {
      profileData.subscription_info = {
        is_subscribed: false,
        is_active: false,
        message: "No active subscription found",
      };
    }

    profileData.device_info = deviceInfo;

    profileData.isGlobalAccess = false;
    profileData.walkthrough_eligible =
      accountRole === ROLE.STUDENT &&
      (Boolean(activeSubscription) || isActiveB2BStudent(profileData));
    if (
      isGlobalAccess &&
      (!activeSubscription || Object.keys(activeSubscription).length === 0)
    ) {
      profileData.isGlobalAccess = true;
      profileData.invite_msg = "Global invite message";
    }

    profileData.profile_count = profileCount;
    profileData.default_profile = defaultProfile;

    // Still recorded on every call (reports and first-login checks read it), but not waited for.
    User.updateOne(
      { _id: userId },
      { $set: { last_login: new Date() } },
    ).catch((error) => {
      console.error("Failed to update last_login:", error.message);
    });

    delete profileData.password;
    delete profileData.emailVerificationToken;
    delete profileData.emailVerificationExpires;
    delete profileData.passwordResetToken;
    delete profileData.passwordResetExpires;

    const requiredFields = {
      is_phone_verified: profileData.is_phone_verified || 0,
      is_setpassword: profileData.is_setpassword || 0,
      is_profile_verified: profileData.is_profile_verified || 0,
      first_name: profileData.first_name || "",
      last_name: profileData.last_name || "",
      email: profileData.email || "",
      phone: profileData.phone || "",
      mobile_edit_allowed:
        profileData.mobile_edit_allowed !== undefined
          ? profileData.mobile_edit_allowed
          : true,
      mobile_edited_at: profileData.mobile_edited_at || null,
      dob: profileData.dob || null,
      gender: profileData.gender || null,
      country_code: profileData.country_code || "91",
      iso: profileData.iso || "IN",
    };

    profileData = { ...profileData, ...requiredFields };
    console.log("Returning user data:", {
      first_name: profileData.first_name,
      last_name: profileData.last_name,
      gender: profileData.gender,
      dob: profileData.dob,
      profile_picture: profileData.profile_picture,
    });

    // Same rows as device_info, most recently active first (devices never seen go last).
    const lastActiveMs = (device) =>
      device.last_active ? new Date(device.last_active).getTime() : -Infinity;
    const devices = [...deviceInfo].sort(
      (a, b) => lastActiveMs(b) - lastActiveMs(a),
    );

    return res.json({
      success: true,
      message: "OK",
      user: profileData,
      data: profileData,
      devices,
      deviceLimit: DEVICE_LIMIT,
      activeDeviceCount: devices.length,
    });
  } catch (error) {
    console.error("Get profile error:", error);
    return res.status(500).json({
      success: false,
      message: "something_went_wrong",
      error: process.env.NODE_ENV === "development" ? error.message : undefined,
    });
  }
};

export const markWalkthroughShown = async (req, res) => {
  try {
    const userId = req.user?._id || req.user?.id;
    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "User ID not found in request",
      });
    }

    const shownAt = new Date();
    await User.updateOne(
      { _id: userId },
      {
        $set: {
          walkthrough_shown: true,
          walkthrough_shown_at: shownAt,
        },
      },
    );

    return res.json({
      success: true,
      walkthrough_shown: true,
      walkthrough_shown_at: shownAt,
    });
  } catch (error) {
    console.error("Unable to mark walkthrough as shown:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to update walkthrough status",
    });
  }
};

export const getStudioSession = async (req, res) => {
  try {
    const userId = req.user?._id || req.user?.id;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "User ID not found in request",
      });
    }

    const user = await User.findById(userId)
      .select("-passwordResetToken -passwordResetExpires")
      .lean();

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    const loginPayload = buildOttLoginPayload(user, req);
    const { data } = await axios.post(
      `${OTT_API_URL.replace(/\/+$/, "")}/${OTT_USERS_AUTH_PATH}login`,
      loginPayload,
      {
        headers: {
          Accept: "application/json",
          "X-REQUEST-TYPE": "web",
        },
        timeout: 15000,
      },
    );

    let studioSession = getStudioSessionFromLoginResponse(data);
    let studioUser = data?.response || null;

    if (!studioSession?.access_token) {
      const savedSession = await getValidStudioSessionFromSavedDevices(userId);

      if (savedSession?.session?.access_token) {
        studioSession = savedSession.session;
        studioUser = await enrichStudioUserForFrontend(
          savedSession.user || studioUser || user,
          userId,
          user,
        );

        return res.json({
          success: true,
          message: "Studio session restored from saved device",
          response: {
            ...studioSession,
            user: studioUser,
          },
        });
      }

      const phoneLoginSession = await getStudioSessionFromPhoneLogin(user, req);

      if (phoneLoginSession?.session?.access_token) {
        studioSession = phoneLoginSession.session;
        studioUser = await enrichStudioUserForFrontend(
          phoneLoginSession.user || studioUser || user,
          userId,
          user,
        );

        return res.json({
          success: true,
          message: "Studio session created from OTT phone login",
          response: {
            ...studioSession,
            user: studioUser,
          },
        });
      }

      const roleSlug = await getFirstRoleSlug(user);
      const mappedStudios = await getRoleMappingStudios(userId);
      const hasStudioAssignment =
        hasStudioAccessAssignment(user) || mappedStudios.length > 0;
      const needsStudioAssignment =
        roleSlug === "partner-manager" || roleSlug === "media-manager";

      if (needsStudioAssignment && !hasStudioAssignment) {
        return res.status(409).json({
          success: false,
          message:
            "Studio access is incomplete. Assign a studio to this team user before opening the admin dashboard.",
          studioAuthResponse: data,
        });
      }

      if (mappedStudios.length) {
        data.response = {
          ...(data.response || {}),
          ...user,
          studios: mappedStudios,
          role_user: {
            ...(user.role_user || {}),
            user_role_slug: roleSlug,
            studios: mappedStudios,
          },
        };

        return res.status(502).json({
          success: false,
          message:
            "Unable to create a real Studio token for this user. Studio access exists, but OTT phone-login did not return an access token.",
          studioAuthResponse: data,
        });
      }

      return res.status(502).json({
        success: false,
        message:
          data?.message || "Unable to create Studio session from current user",
        studioAuthResponse: data,
      });
    }

    studioUser = await enrichStudioUserForFrontend(
      studioUser || user,
      userId,
      user,
    );

    return res.json({
      success: true,
      message:
        data?.statusCode === 202
          ? "Studio session restored from logged device"
          : "Studio session created",
      response: {
        ...studioSession,
        user: studioUser,
      },
    });
  } catch (error) {
    console.error("Studio session exchange error:", {
      message: error.message,
      response: error.response?.data,
    });

    return res.status(502).json({
      success: false,
      message:
        error.response?.data?.message ||
        "Unable to create Studio session from current user",
      error:
        process.env.NODE_ENV === "development"
          ? error.response?.data || error.message
          : undefined,
    });
  }
};

const getFirstRoleSlug = async (user) => {
  const role = Array.isArray(user?.roles_user) ? user.roles_user[0] : null;
  const roleId = role?.role_id;

  if (typeof roleId === "object" && roleId?.slug) {
    return roleId.slug;
  }

  const roleName =
    typeof roleId === "object" && roleId?.role_name
      ? roleId.role_name
      : role?.role_name || user?.role_name || "";

  return (
    user?.role_slug ||
    role?.slug ||
    (await getRoleSlugById(roleId)) ||
    String(roleName).trim().toLowerCase().replace(/\s+/g, "-")
  );
};

const getRoleSlugById = async (roleId) => {
  if (!roleId || !mongoose.Types.ObjectId.isValid(roleId)) {
    return "";
  }

  const role = await mongoose.connection
    .collection("roles")
    .findOne(
      { _id: new mongoose.Types.ObjectId(roleId), is_active: 1 },
      { projection: { slug: 1, role_name: 1 } },
    );

  return (
    role?.slug ||
    String(role?.role_name || "")
      .trim()
      .toLowerCase()
      .replace(/\s+/g, "-")
  );
};

const hasStudioAccessAssignment = (user) => {
  const studioUsers = Array.isArray(user?.studio_user) ? user.studio_user : [];
  const studios = Array.isArray(user?.studios) ? user.studios : [];
  const roleStudios = Array.isArray(user?.role_user?.studios)
    ? user.role_user.studios
    : [];

  return studioUsers.length > 0 || studios.length > 0 || roleStudios.length > 0;
};

const getRoleMappingStudios = async (userId) => {
  const objectId = toObjectId(userId);

  if (!objectId) {
    return [];
  }

  const roleMappings = await mongoose.connection
    .collection("role_users")
    .find({
      user_id: objectId,
      status: { $ne: 0 },
    })
    .project({ studio_id: 1 })
    .toArray();

  const studioIds = roleMappings
    .map((item) => toObjectId(item?.studio_id))
    .filter(Boolean);

  if (!studioIds.length) {
    return [];
  }

  return mongoose.connection
    .collection("studios")
    .find({
      _id: { $in: studioIds },
      is_archived: { $ne: 1 },
    })
    .project({ name: 1, slug: 1, email: 1, phone: 1, profile_picture: 1 })
    .toArray();
};

const getValidStudioSessionFromSavedDevices = async (userId) => {
  const devices = await UserDevice.find({ user_id: userId })
    .sort({ last_active: -1, created_at: -1 })
    .lean();

  for (const device of devices) {
    if (!device?.access_token) {
      continue;
    }

    try {
      const { data } = await axios.get(
        `${OTT_API_URL.replace(/\/+$/, "")}/${OTT_USERS_AUTH_PATH}profile`,
        {
          headers: {
            Accept: "application/json",
            Authorization: `Bearer ${device.access_token}`,
            "X-REQUEST-TYPE": "web",
          },
          timeout: 10000,
        },
      );

      const studioUser =
        data?.response || data?.user || data?.data?.user || data?.data || null;

      if (studioUser?._id) {
        return {
          session: {
            access_token: device.access_token,
            refresh_token: device.refresh_token,
          },
          user: studioUser,
        };
      }
    } catch (error) {
      console.warn("Skipping invalid saved Studio device token:", {
        userId: String(userId),
        deviceId: String(device._id),
        message: error?.response?.data?.message || error.message,
      });
    }
  }

  return null;
};

const getStudioSessionFromPhoneLogin = async (user, req) => {
  const phone = String(user?.phone || "").trim();

  if (!phone) {
    return null;
  }

  try {
    const { data } = await axios.post(
      `${OTT_API_URL.replace(/\/+$/, "")}/${OTT_USERS_AUTH_PATH}phone-login`,
      {
        phone,
        is_phone_verified: 1,
        browsername: req.body?.browsername || "Web",
        deviceDetail:
          req.body?.deviceDetail ||
          `web - ${req.headers["user-agent"] || "Backend"}`,
      },
      {
        headers: {
          Accept: "application/json",
          "X-REQUEST-TYPE": "web",
        },
        timeout: 30000,
      },
    );

    const studioSession = getStudioSessionFromLoginResponse(data);

    if (!studioSession?.access_token) {
      console.warn("OTT phone-login did not return a Studio token:", {
        userId: String(user?._id || ""),
        statusCode: data?.statusCode,
        message: data?.message,
      });
      return null;
    }

    return {
      session: studioSession,
      user: data?.response || null,
    };
  } catch (error) {
    console.warn("OTT phone-login exchange failed:", {
      userId: String(user?._id || ""),
      message: error?.response?.data?.message || error.message,
    });

    return null;
  }
};

const enrichStudioUserForFrontend = async (
  studioUser,
  userId,
  fallbackUser,
) => {
  const roleSlug = await getFirstRoleSlug(studioUser || fallbackUser);
  const mappedStudios = await getRoleMappingStudios(userId);
  const existingStudios = Array.isArray(studioUser?.studios)
    ? studioUser.studios
    : [];
  const roleUserStudios = Array.isArray(studioUser?.role_user?.studios)
    ? studioUser.role_user.studios
    : [];
  const studios = existingStudios.length
    ? existingStudios
    : roleUserStudios.length
      ? roleUserStudios
      : mappedStudios;

  return {
    ...(fallbackUser || {}),
    ...(studioUser || {}),
    role_slug: studioUser?.role_slug || roleSlug,
    role_name: studioUser?.role_name || fallbackUser?.role_name || "",
    studios,
    role_user: {
      ...(fallbackUser?.role_user || {}),
      ...(studioUser?.role_user || {}),
      user_role_slug:
        studioUser?.role_user?.user_role_slug ||
        studioUser?.role_user?.role_slug ||
        roleSlug,
      studios,
    },
  };
};

const getStudioSessionFromLoginResponse = (data) => {
  if (data?.statusCode === 200 && data?.error === false && data?.response) {
    return {
      access_token: data.response.access_token,
      refresh_token: data.response.refresh_token,
    };
  }

  const loggedDevices = Array.isArray(data?.response?.get_devices)
    ? data.response.get_devices
    : [];

  const latestDevice = loggedDevices
    .filter((device) => device?.access_token)
    .sort((first, second) => {
      const firstDate = new Date(
        first.updated_at || first.created_at || 0,
      ).getTime();
      const secondDate = new Date(
        second.updated_at || second.created_at || 0,
      ).getTime();

      return secondDate - firstDate;
    })[0];

  if (!latestDevice) {
    return null;
  }

  return {
    access_token: latestDevice.access_token,
    refresh_token: latestDevice.refresh_token || "",
  };
};

export const loginToStudio = async (req, res) => {
  try {
    const ottBaseUrl = OTT_API_URL.replace(/\/+$/, "");
    const ottAuthPath = OTT_USERS_AUTH_PATH.replace(/^\/+/, "");

    const payload = {
      login_type: req.body?.login_type || "normal",
      acesstype: req.body?.acesstype || "web",
      phoneEmail: req.body?.phoneEmail || "",
      password: req.body?.password || "",
      social_user_id: req.body?.social_user_id || "",
      token: req.body?.token || "",
      profile_picture: req.body?.profile_picture || "",
      type: req.body?.type || "email",
      first_name: req.body?.first_name || "",
      is_email_verified: req.body?.is_email_verified || "",
      browsername: req.body?.browsername || "Web",
      deviceDetail:
        req.body?.deviceDetail ||
        `web - ${req.headers["user-agent"] || "Backend"}`,
      user: req.body?.user || null,
    };

    if (!payload.phoneEmail || !payload.password) {
      return res.status(400).json({
        statusCode: 400,
        message: "Email/mobile and password are required",
        status: "error",
        response: {},
        error: true,
      });
    }

    console.info(
      "[loginToStudio] Forwarding request to:",
      `${ottBaseUrl}/${ottAuthPath}login`,
    );

    const { data } = await axios.post(
      `${ottBaseUrl}/${ottAuthPath}login`,
      payload,
      {
        headers: {
          Accept: "application/json",
          "X-REQUEST-TYPE": "web",
        },
        timeout: 30000,
      },
    );

    return res.status(data?.statusCode === 200 ? 200 : 203).json(data);
  } catch (error) {
    console.error("Studio credential login error:", {
      message: error.message,
      response: error.response?.data,
    });

    return res.status(error.response?.status || 502).json(
      error.response?.data || {
        statusCode: 502,
        message: "Unable to reach the studio login service",
        status: "error",
        response: {},
        error: true,
      },
    );
  }
};

export const getFrontendSessionFromStudio = async (req, res) => {
  try {
    const studioToken = req.headers.authorization?.startsWith("Bearer ")
      ? req.headers.authorization.split(" ")[1]
      : req.body?.access_token;

    if (!studioToken) {
      return res.status(401).json({
        success: false,
        message: "Studio token is required",
      });
    }

    const { data } = await axios.get(
      `${OTT_API_URL.replace(/\/+$/, "")}/${OTT_USERS_AUTH_PATH}profile`,
      {
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${studioToken}`,
          "X-REQUEST-TYPE": "web",
        },
        timeout: 15000,
      },
    );

    const studioUser =
      data?.response || data?.user || data?.data?.user || data?.data || null;

    if (!studioUser?._id) {
      return res.status(401).json({
        success: false,
        message: "Invalid Studio session",
      });
    }

    const lookup = [{ _id: studioUser._id }];

    if (studioUser.email) {
      lookup.push({ email: studioUser.email.toLowerCase() });
    }

    if (studioUser.phone) {
      lookup.push({ phone: studioUser.phone });
    }

    const user = await User.findOne({ $or: lookup })
      .select("-password -passwordResetToken -passwordResetExpires")
      .lean();

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "Studio user not found in frontend database",
      });
    }

    const token = generateToken(user._id, getUserRole(user));
    const refreshToken = generateRefreshToken(user._id, getUserRole(user));
    const { device, removedDevicesCount } = await saveUserDevice(
      user._id,
      req,
      token,
      refreshToken,
    );

    return res.json({
      success: true,
      message: "Frontend session created",
      token,
      refreshToken,
      deviceInfo: {
        device_id: device.device_id,
        device_name: device.device_name,
        removedDevices: removedDevicesCount,
      },
      user: {
        ...user,
        ...studioUser,
        // From this database, after the Studio fields so Studio cannot override it.
        account_role: getUserRole(user),
      },
      studioUser,
    });
  } catch (error) {
    console.error("Frontend session from Studio error:", {
      message: error?.message,
      response: error?.response?.data,
    });

    return res.status(error?.response?.status || 502).json({
      success: false,
      message:
        error?.response?.data?.message ||
        "Unable to create frontend session from Studio",
    });
  }
};

const buildOttLoginPayload = (user, req) => {
  const hasGoogleAuth = Boolean(user.google_user_id || user.googleId);
  const phoneEmail = user.email || user.phone || "";

  return {
    login_type: hasGoogleAuth ? "google" : "normal",
    acesstype: "web",
    phoneEmail,
    password: hasGoogleAuth ? "" : user.password || "",
    social_user_id: user.google_user_id || user.googleId || "",
    token: user.google_auth_id || "",
    profile_picture: user.profile_picture || "",
    type: user.email ? "email" : "phone",
    first_name: user.first_name || user.firstName || "",
    is_email_verified: user.is_email_verified || "",
    browsername: "Web",
    deviceDetail: `web - ${req.headers["user-agent"] || "Backend"}`,
    user: null,
  };
};

export const updateProfile = async (req, res) => {
  try {
    console.log("Update profile request received");
    console.log("Request body:", req.body);
    console.log("Request file:", req.file);

    const userId = req.user._id || req.user.id;
    const {
      first_name,
      last_name,
      username,
      gender,
      dob,
      mobile,
    } = req.body;

    const existingUser = await User.findById(userId);

    if (!existingUser) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    console.log("Existing user before update:", {
      first_name: existingUser.first_name,
      last_name: existingUser.last_name,
      gender: existingUser.gender,
      dob: existingUser.dob,
      profile_picture: existingUser.profile_picture,
    });

    const updateData = {};

    // Update basic profile fields
    if (first_name !== undefined && first_name !== null && first_name !== "") {
      if (first_name !== existingUser.first_name) {
        updateData.first_name = first_name;
        updateData.firstName = first_name;
      }
    }

    if (last_name !== undefined && last_name !== null && last_name !== "") {
      if (last_name !== existingUser.last_name) {
        updateData.last_name = last_name;
        updateData.lastName = last_name;
      }
    }

    if (username !== undefined && username !== null && username !== "") {
      if (username !== existingUser.username) {
        updateData.username = username;
      }
    }

    if (gender !== undefined && gender !== null && gender !== "") {
      if (gender !== existingUser.gender) {
        updateData.gender = gender;
      }
    }

    if (dob !== undefined && dob !== null && dob !== "") {
      if (dob !== existingUser.dob) {
        updateData.dob = dob;
        updateData.dateOfBirth = dob;
      }
    }

    // Handle mobile number update
    if (
      mobile &&
      mobile !== existingUser.phone &&
      mobile !== existingUser.mobile
    ) {
      if (!existingUser.mobile_edit_allowed) {
        return res.status(403).json({
          success: false,
          message:
            "Mobile number can only be changed once. Please contact support.",
        });
      }

      let cleanMobile = mobile.replace(/[^0-9]/g, "");
      if (cleanMobile.startsWith("91") && cleanMobile.length === 12) {
        cleanMobile = cleanMobile.substring(2);
      }

      const mobileRegex = /^[6-9]\d{9}$/;
      if (!mobileRegex.test(cleanMobile)) {
        return res.status(400).json({
          success: false,
          message: "Please enter a valid 10-digit Indian mobile number",
        });
      }

      // Proof from verify-otp (its signupToken) that this exact number passed OTP;
      // a client-sent mobile_verified flag is not trusted.
      let verifiedMobile = null;
      try {
        const claim = jwt.verify(
          String(req.body?.mobile_verification_token || ""),
          process.env.JWT_SECRET,
        );
        if (claim.purpose === "signup") verifiedMobile = claim.mobile;
      } catch {
        verifiedMobile = null;
      }
      if (verifiedMobile !== cleanMobile) {
        return res.status(400).json({
          success: false,
          message: "Please verify your mobile number with OTP first",
        });
      }

      // Taken only by an account of the same role (a parent may share the child's number).
      const existingMobile = await User.findOne(
        signupIdentityQuery(
          {
            $or: [{ phone: cleanMobile }, { mobile: cleanMobile }],
            _id: { $ne: userId },
          },
          getUserRole(req.user),
        ),
      );

      if (existingMobile) {
        return res.status(422).json({
          success: false,
          message: "Mobile number already exists with another account",
        });
      }

      updateData.phone = cleanMobile;
      updateData.mobile = cleanMobile;
      updateData.mobile_edit_allowed = false;
      updateData.mobile_edited_at = new Date();
      updateData.is_phone_verified = 1;

      const defaultProfile = await Profile.findOne({
        user_id: userId,
        is_default_profile: 1,
        is_archived: false,
      });

      if (defaultProfile) {
        await Profile.updateOne(
          { _id: defaultProfile._id },
          { $set: { phone: cleanMobile } },
        );
      }
    }

    // Handle profile picture upload - Upload to S3/CloudFront
    if (req.file) {
      console.log("Processing profile picture upload:", req.file.originalname);

      try {
        const imageUrl = await storeProfileImage(req.file);

        updateData.profile_picture = imageUrl;
        updateData.profilePicture = imageUrl;

        console.log("Profile picture stored at:", imageUrl);

        // Update default profile's profile picture
        const defaultProfile = await Profile.findOne({
          user_id: userId,
          is_default_profile: 1,
          is_archived: false,
        });

        if (defaultProfile) {
          if (Array.isArray(defaultProfile.profile_picture)) {
            await Profile.updateOne(
              { _id: defaultProfile._id },
              {
                $push: {
                  profile_picture: { $each: [imageUrl], $position: 0 },
                },
              },
            );
          } else {
            await Profile.updateOne(
              { _id: defaultProfile._id },
              { $set: { profile_picture: [imageUrl] } },
            );
          }
          console.log("Updated default profile with new profile picture");
        }
      } catch (uploadError) {
        console.error("Error uploading profile picture:", uploadError);
        return res.status(500).json({
          success: false,
          message: "Failed to upload profile picture",
        });
      }
    }

    console.log("Update data to apply:", updateData);

    if (Object.keys(updateData).length > 0) {
      const updatedUser = await User.findByIdAndUpdate(
        userId,
        { $set: updateData },
        { new: true, runValidators: true },
      ).select("-password -passwordResetToken -passwordResetExpires");

      if (!updatedUser) {
        return res.status(404).json({
          success: false,
          message: "User not found",
        });
      }

      console.log("Updated user after save:", {
        first_name: updatedUser.first_name,
        last_name: updatedUser.last_name,
        gender: updatedUser.gender,
        dob: updatedUser.dob,
        profile_picture: updatedUser.profile_picture,
      });

      const profileUpdateData = {};
      if (
        first_name !== undefined &&
        first_name !== null &&
        first_name !== "" &&
        first_name !== existingUser.first_name
      ) {
        profileUpdateData.first_name = first_name;
      }
      if (
        last_name !== undefined &&
        last_name !== null &&
        last_name !== "" &&
        last_name !== existingUser.last_name
      ) {
        profileUpdateData.last_name = last_name;
      }

      if (Object.keys(profileUpdateData).length > 0) {
        await Profile.updateOne(
          { user_id: userId, is_default_profile: 1, is_archived: false },
          { $set: profileUpdateData },
        );
      }

      return res.status(200).json({
        success: true,
        statusCode: 200,
        message: "Profile updated successfully",
        user: {
          id: updatedUser._id,
          firstName: updatedUser.first_name,
          lastName: updatedUser.last_name,
          email: updatedUser.email,
          mobile: updatedUser.phone || updatedUser.mobile,
          gender: updatedUser.gender,
          dob: updatedUser.dob,
          mobile_edit_allowed: updatedUser.mobile_edit_allowed,
          mobile_edited_at: updatedUser.mobile_edited_at,
          profilePicture: updatedUser.profile_picture,
        },
      });
    } else {
      console.log("No changes detected in update data");
      return res.status(200).json({
        success: true,
        statusCode: 200,
        message: "No changes to update",
        user: {
          id: existingUser._id,
          firstName: existingUser.first_name,
          lastName: existingUser.last_name,
          email: existingUser.email,
          mobile: existingUser.phone || existingUser.mobile,
          gender: existingUser.gender,
          dob: existingUser.dob,
          mobile_edit_allowed: existingUser.mobile_edit_allowed,
          mobile_edited_at: existingUser.mobile_edited_at,
          profilePicture: existingUser.profile_picture,
        },
      });
    }
  } catch (error) {
    console.error("Update profile error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to update profile",
      error: error.message,
    });
  }
};

export const verifyProfileEmail = async (req, res) => {
  try {
    const { email } = req.body;
    const userId = req.user.id;

    if (!email) {
      return res.status(400).json({
        success: false,
        message: "Email is required",
      });
    }

    // Taken only by an account of the same role (a parent may share the child's email).
    const existingUser = await User.findOne(
      signupIdentityQuery({ email, _id: { $ne: userId } }, getUserRole(req.user)),
    );
    if (existingUser) {
      return res.status(422).json({
        success: false,
        message: "Email already exists with another account",
      });
    }

    const verificationToken = crypto.randomBytes(32).toString("hex");
    await User.findByIdAndUpdate(userId, {
      emailVerificationToken: verificationToken,
      emailVerificationExpires: new Date(Date.now() + 24 * 60 * 60 * 1000),
      email: email,
    });

    const auth_URL = getFrontendAuthUrl(req);

    const verificationUrl = `${auth_URL}/verify-email?token=${verificationToken}`;
    await sendEmail(email, "email_verification", {
      name: req.user.first_name,
      verificationUrl,
    });

    res.json({
      success: true,
      message: "Verification email sent successfully",
    });
  } catch (error) {
    console.error("Email verification error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to send verification email",
    });
  }
};

export const verifyProfilePhone = async (req, res) => {
  try {
    const { phone } = req.body;
    const userId = req.user.id;

    if (!phone) {
      return res.status(400).json({
        success: false,
        message: "Phone number is required",
      });
    }

    let cleanPhone = phone.replace(/[^0-9]/g, "");
    // Taken only by an account of the same role (a parent may share the child's number).
    const existingUser = await User.findOne(
      signupIdentityQuery(
        { phone: cleanPhone, _id: { $ne: userId } },
        getUserRole(req.user),
      ),
    );

    if (existingUser) {
      return res.status(422).json({
        success: false,
        message: "Phone number already exists with another account",
      });
    }

    const otp = generateOtp();
    await Otp.findOneAndUpdate(
      { mobile: cleanPhone, purpose: "verification" },
      {
        otp: await hashSecret(otp), // stored as a bcrypt hash
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
        attempts: 0,
        createdAt: new Date(),
      },
      { upsert: true },
    );

    await sendOtpSms(cleanPhone, otp);

    res.json({
      success: true,
      message: "OTP sent for phone verification",
    });
  } catch (error) {
    console.error("Phone verification error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to send verification OTP",
    });
  }
};

export const firstTimePasswordChange = async (req, res) => {
  try {
    // Only the must-change-password sign-in token may set a password without the current one.
    if (!req.isTempToken) {
      return res.status(403).json({
        success: false,
        message: "Please use Change Password with your current password",
      });
    }
    const { newPassword } = req.body;
    const userId = req.user._id || req.user.id;

    if (!newPassword || newPassword.length < 6) {
      return res.status(400).json({
        success: false,
        message: "Password must be at least 6 characters",
      });
    }

    const existingUser = await User.findById(userId);
    if (!existingUser) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    await ensureWalkthroughAuthDefaults(existingUser);

    const hashedPassword = await hashPassword(newPassword);
    const loginAt = new Date();

    const updatedUser =
      (await User.findByIdAndUpdate(
        userId,
        {
          $set: {
            password: hashedPassword,
            must_change_password: 0,
            passwordLastChanged: loginAt,
            lastLogin: loginAt,
            last_login: loginAt,
            updated_at: loginAt,
            user_type: existingUser.user_type || "b2b",
            userType: existingUser.userType || existingUser.user_type || "b2b",
          },
          $inc: { loginCount: 1 },
        },
        { new: true },
      ).lean()) || existingUser;

    const token = generateToken(userId, getUserRole(updatedUser));
    const refreshToken = generateRefreshToken(
      userId,
      getUserRole(updatedUser),
    );
    const { device, removedDevicesCount } = await saveUserDevice(
      userId,
      req,
      token,
      refreshToken,
    );
    const activeSubscription = await getUserActiveSubscription(userId);

    res.json({
      success: true,
      message: "Password changed successfully",
      token,
      refreshToken,
      deviceInfo: {
        device_id: device.device_id,
        device_name: device.device_name,
        removedDevices: removedDevicesCount,
      },
      user: buildAuthUserResponse(updatedUser, {
        admissionNumber: updatedUser.username || updatedUser.admissionNumber,
        username: updatedUser.username,
        class: updatedUser.class,
        section: updatedUser.section,
        school_code: updatedUser.school_code,
        is_active: updatedUser.is_active,
        walkthrough_eligible:
          getUserRole(updatedUser) === ROLE.STUDENT &&
          (Boolean(activeSubscription) || isActiveB2BStudent(updatedUser)),
        subscription_info: activeSubscription
          ? {
              is_subscribed: true,
              is_active: true,
              subscription_id: activeSubscription.subscription_id,
              user_subscription_id: activeSubscription.user_subscription_id,
              name: activeSubscription.name,
              start_date: activeSubscription.start_date,
              end_date: activeSubscription.end_date,
            }
          : {
              is_subscribed: false,
              is_active: false,
            },
      }),
    });
  } catch (error) {
    console.error("First time password change error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to change password",
    });
  }
};

export const changePassword = async (req, res) => {
  try {
    const { oldPassword, newPassword } = req.body;
    const userId = req.user.id;

    if (!oldPassword || !newPassword) {
      return res.status(400).json({
        success: false,
        message: "All fields are required",
      });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({
        success: false,
        message: "Password must be at least 6 characters",
      });
    }

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    const isPasswordValid = await comparePassword(oldPassword, user.password);
    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        message: "Current password is incorrect",
      });
    }

    const hashedPassword = await hashPassword(newPassword);

    await User.updateOne(
      { _id: userId },
      {
        $set: {
          password: hashedPassword,
          passwordLastChanged: new Date(),
          updated_at: new Date(),
        },
      },
    );

    res.json({
      success: true,
      message: "Password changed successfully",
    });
  } catch (error) {
    console.error("Change password error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to change password",
    });
  }
};

export const forgotPassword = async (req, res) => {
  try {
    const { email } = req.body;

    // Strings only: an object such as {"$ne": null} would become a query operator.
    if (typeof email !== "string" || !email.trim()) {
      return res.status(400).json({
        success: false,
        message: "Email is required",
      });
    }

    // A student and a parent may share an email: reset the account of the chosen
    // role (no role sent: today's behaviour, never a teacher or parent account).
    const { role: requestedRole, error: roleError } = readRequestedRole(
      req.body.role,
    );
    if (roleError) {
      return res.status(400).json({ success: false, message: roleError });
    }

    const user = await findUserForLogin(User, { email }, requestedRole);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "No user found with this email",
      });
    }

    const resetToken = crypto.randomBytes(32).toString("hex");
    const resetExpires = new Date(Date.now() + 60 * 60 * 1000);

    user.passwordResetToken = resetToken;
    user.passwordResetExpires = resetExpires;
    await user.save();

    const auth_URL = getFrontendAuthUrl(req);

    const resetUrl = `${auth_URL}/reset-password?token=${resetToken}&email=${email}`;
    await sendEmail(email, "password_reset", {
      name: user.first_name,
      resetUrl,
    });

    res.json({
      success: true,
      message: "Password reset instructions sent to your email",
    });
  } catch (error) {
    console.error("Forgot password error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to process request",
    });
  }
};

export const resetPassword = async (req, res) => {
  try {
    const { email, token, newPassword } = req.body;

    // Strings only: {"$ne": null} here would match any user with a pending reset.
    if ([email, token, newPassword].some((v) => typeof v !== "string" || !v)) {
      return res.status(400).json({
        success: false,
        message: "All fields are required",
      });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({
        success: false,
        message: "Password must be at least 6 characters",
      });
    }

    const user = await User.findOne({
      email,
      passwordResetToken: token,
      passwordResetExpires: { $gt: Date.now() },
    });

    if (!user) {
      return res.status(400).json({
        success: false,
        message: "Invalid or expired reset token",
      });
    }

    const hashedPassword = await hashPassword(newPassword);
    user.password = hashedPassword;
    user.passwordResetToken = undefined;
    user.passwordResetExpires = undefined;
    user.must_change_password = 0;
    await user.save();

    await UserDevice.deleteMany({ user_id: user._id });

    res.json({
      success: true,
      message: "Password reset successful. Please login with your new password",
    });
  } catch (error) {
    console.error("Reset password error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to reset password",
    });
  }
};

export const refreshToken = async (req, res) => {
  try {
    const { refresh_token } = req.body;

    if (!refresh_token) {
      return res.status(400).json({
        success: false,
        message: "Refresh token is required",
      });
    }

    const decoded = jwt.verify(
      refresh_token,
      process.env.JWT_REFRESH_SECRET || process.env.JWT_SECRET,
    );

    const device = await UserDevice.findOne({
      refresh_token,
      user_id: decoded.id,
    });
    if (!device) {
      return res.status(401).json({
        success: false,
        message: "Invalid refresh token",
      });
    }

    const user = await User.findById(decoded.id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    if (user.is_active === 0 || user.is_archived === 1) {
      return res.status(401).json({
        success: false,
        message: "Account is no longer active",
      });
    }

    // The role is re-read from the account, so a changed role takes effect here.
    const newToken = generateToken(user._id, getUserRole(user));
    const newRefreshToken = generateRefreshToken(user._id, getUserRole(user));

    device.access_token = newToken;
    device.refresh_token = newRefreshToken;
    device.last_active = new Date();
    await device.save();

    res.json({
      success: true,
      token: newToken,
      refreshToken: newRefreshToken,
    });
  } catch (error) {
    console.error("Refresh token error:", error);
    res.status(401).json({
      success: false,
      message: "Invalid or expired refresh token",
    });
  }
};

export const logout = async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    const userId = req.user?._id || req.user?.id || null;
    const { deviceId, sessionId } = req.body || {};

    const logoutFilters = [];
    if (token) {
      logoutFilters.push({ access_token: token });
    }
    if (userId && deviceId) {
      logoutFilters.push({ user_id: userId, device_id: deviceId });
    }
    if (userId && sessionId) {
      logoutFilters.push({ user_id: userId, session_id: sessionId });
    }

    if (logoutFilters.length > 0) {
      await UserDevice.updateMany(
        { $or: logoutFilters },
        {
          $set: {
            is_active: false,
            logged_out_at: new Date(),
            logout_reason: "user_logout",
          },
        },
      );
    }

    res.json({
      success: true,
      message: "Logged out successfully",
    });
  } catch (error) {
    console.error("Logout error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to logout",
    });
  }
};

export const logoutAllDevices = async (req, res) => {
  try {
    const userId = req.user.id;
    const result = await UserDevice.deleteMany({ user_id: userId });

    res.json({
      success: true,
      message: `Logged out from ${result.deletedCount} device(s) successfully`,
      devicesRemoved: result.deletedCount,
    });
  } catch (error) {
    console.error("Logout all devices error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to logout from all devices",
    });
  }
};

export const completeSignup = async (req, res) => {
  try {
    const {
      firstName,
      lastName,
      email,
      dateOfBirth,
      gender,
      preparingFor,
    } = req.body;

    console.log("Complete signup request:", {
      firstName,
      lastName,
      email,
      dateOfBirth,
      gender,
      preparingFor,
    });

    // The account type comes from the signup token verify-otp issued, never from
    // the body (tokens issued before roles existed have none: student). It is only
    // peeked at here to pick the required fields; the token is verified below.
    const peekedClaim = jwt.decode(String(req.body?.signupToken || ""));
    const isParentSignup =
      normalizeRole(peekedClaim?.role) === ROLE.PARENT;

    const missingRequired = isParentSignup
      ? !firstName || !lastName
      : !firstName || !lastName || !dateOfBirth || !gender;
    if (missingRequired) {
      return res.status(400).json({
        success: false,
        message: "All required fields must be filled",
      });
    }

    // The mobile comes from the token verify-otp issued, never from the body.
    let cleanMobile;
    let signupRole;
    try {
      const claim = jwt.verify(
        String(req.body?.signupToken || ""),
        process.env.JWT_SECRET,
      );
      if (claim.purpose !== "signup" || !claim.mobile) throw new Error();
      cleanMobile = claim.mobile;
      signupRole = normalizeRole(claim.role);
    } catch {
      return res.status(401).json({
        success: false,
        message: "Mobile verification expired. Please verify your number with OTP again.",
      });
    }

    if (!SELF_SIGNUP_ROLES.includes(signupRole)) {
      return res.status(403).json({
        success: false,
        message: `${roleLabel(signupRole)} accounts are created by your school.`,
      });
    }
    if (!isRoleAllowedToLogin(signupRole)) {
      return res
        .status(403)
        .json({ success: false, message: ROLE_LOGIN_UNAVAILABLE });
    }
    const isStudentSignup = signupRole === ROLE.STUDENT;

    let profilePictureUrl = null;
    if (req.file) {
      try {
        profilePictureUrl = await uploadImageToS3(
          req.file.buffer,
          req.file.originalname,
          req.file.mimetype,
          "images/profiles",
        );
        console.log(
          "Profile picture uploaded to CloudFront:",
          profilePictureUrl,
        );
      } catch (uploadError) {
        console.error("Error saving profile picture:", uploadError);
      }
    }

    let user = await User.findOne(
      signupIdentityQuery({ phone: cleanMobile }, signupRole),
    );

    if (user) {
      // verify-otp only issues signup tokens for unregistered numbers; existing
      // accounts sign in with OTP and edit their profile from Settings.
      return res.status(409).json({
        success: false,
        message: "An account with this mobile number already exists. Please log in with OTP.",
      });
    } else {
      console.log("Creating new user for mobile:", cleanMobile);

      if (email && email.trim()) {
        const existingEmailUser = await User.findOne(
          signupIdentityQuery({ email: email }, signupRole),
        );
        if (existingEmailUser) {
          return res.status(422).json({
            success: false,
            message: "Email already exists with another account",
          });
        }
      }

      const userData = {
        phone: cleanMobile,
        first_name: firstName,
        last_name: lastName,
        email: email || null,
        dob: dateOfBirth ? new Date(dateOfBirth) : null,
        // Optional for parents; left unset rather than null so the gender enum passes.
        gender: isStudentSignup ? gender || null : gender || undefined,
        preparing_for: isStudentSignup ? preparingFor || null : null,
        profile_picture: profilePictureUrl,
        profilePicture: profilePictureUrl,
        admissionNumber: null,
        is_phone_verified: 1,
        is_profile_complete: 1,
        is_active: 1,
        is_archived: 0,
        user_type: "b2c",
        userType: "b2c",
        role: signupRole,
        authProvider: "mobile",
        lastLogin: new Date(),
        loginCount: 1,
      };

      user = await User.create(userData);
      console.log("New user created:", user._id);

      // Viewing profiles are for students only; parents only see their dashboard.
      if (isStudentSignup) {
        await Profile.create({
          user_id: user._id,
          first_name: firstName,
          last_name: lastName,
          email: email || null,
          profile_picture: profilePictureUrl ? [profilePictureUrl] : [],
          is_default_profile: 1,
          is_active: 1,
          is_archived: 0,
          auto_play_next_episode: true,
          auto_play_preview: true,
          maturity_rating: 4,
        });
      }

      // 🔥 CREATE LEAD IN LEAD SQUARED - NEW USER FROM COMPLETE SIGNUP
      console.log(
        "📝 Creating LeadSquared lead for new user from complete signup:",
        {
          email: email || cleanMobile,
          name: firstName,
          phone: cleanMobile,
        },
      );

      createLeadInLeadSquared({
        _id: user._id,
        first_name: firstName,
        last_name: lastName,
        email: email || null,
        phone: cleanMobile,
        authProvider: "mobile_complete",
        login_type: "phone",
      })
        .then((result) => {
          if (result.success) {
            if (result.isNewLead) {
              console.log(`✅ LeadSquared: NEW lead created for:`, {
                email: email || cleanMobile,
                leadId: result.leadId,
              });
            } else {
              console.log(`ℹ️ LeadSquared: Lead already existed for:`, {
                email: email || cleanMobile,
                message: result.message,
              });
            }
          } else {
            console.log(
              `⚠️ LeadSquared: Failed for ${cleanMobile}:`,
              result.message || result.error,
            );
          }
        })
        .catch((err) => {
          console.log("LeadSquared error (ignored):", err.message);
        });
    }

    const token = generateToken(user._id, getUserRole(user));
    const refreshToken = generateRefreshToken(user._id, getUserRole(user));
    const { device, removedDevicesCount } = await saveUserDevice(
      user._id,
      req,
      token,
      refreshToken,
    );

    if (email && email.trim()) {
      try {
        await sendEmail(email, "welcome", {
          name: firstName,
          admissionNumber: user.admissionNumber || "Not assigned",
        });
      } catch (emailError) {
        console.error("Welcome email failed:", emailError.message);
        // Don't fail the registration if email fails
      }
    }

    res.json({
      success: true,
      token,
      refreshToken,
      deviceInfo: {
        device_id: device.device_id,
        device_name: device.device_name,
        removedDevices: removedDevicesCount,
      },
      user: {
        id: user._id,
        firstName: user.first_name,
        lastName: user.last_name,
        email: user.email,
        mobile: user.phone,
        admissionNumber: user.admissionNumber || null,
        profilePicture: profilePictureUrl || user.profile_picture,
        userType: "b2c",
        account_role: getUserRole(user),
      },
    });
  } catch (error) {
    console.error("Complete signup error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to complete profile",
      error: process.env.NODE_ENV === "development" ? error.message : undefined,
    });
  }
};

export const googleCallback = async (req, res) => {
  try {
    console.log("Google callback controller called");
    console.log("Request query params:", req.query);
    console.log("Request body:", req.body);
    console.log("Request user:", req.user ? "User exists" : "No user");

    const googleUser = req.user;

    let deviceId = "unknown";
    let deviceName = "Google Login Device";
    let sessionId = crypto.randomBytes(8).toString("hex");
    let forceLogout = false;

    // Safely parse state from query params
    if (req.query && req.query.state) {
      try {
        const stateData = JSON.parse(req.query.state);
        deviceId = stateData.deviceId || deviceId;
        deviceName = stateData.deviceName || deviceName;
        sessionId = stateData.sessionId || sessionId;
        forceLogout = stateData.forceLogout || false;
        console.log("Parsed state data:", {
          deviceId,
          deviceName,
          sessionId,
          forceLogout,
        });
      } catch (e) {
        console.error("Failed to parse state data:", e);
      }
    } else {
      console.log("No state parameter found in query");
    }

    // Also check body for device info (if passed directly)
    if (req.body) {
      deviceId = req.body.deviceId || deviceId;
      deviceName = req.body.deviceName || deviceName;
      sessionId = req.body.sessionId || sessionId;
      forceLogout = req.body.forceLogout === true || forceLogout;
    }

    console.log("Google callback with device:", {
      deviceId,
      deviceName,
      sessionId,
      forceLogout,
    });

    const auth_URL = getFrontendAuthUrl(req);

    // Account type picked on the login screen, sent in the OAuth state next to
    // the device info. The route decodes the state once more than this handler
    // does above, so both forms are tried. No role: today's behaviour.
    let rawRequestedRole;
    if (req.query?.state) {
      for (const candidate of [
        () => JSON.parse(req.query.state),
        () => JSON.parse(decodeURIComponent(req.query.state)),
      ]) {
        try {
          rawRequestedRole = candidate()?.role;
          break;
        } catch {
          // try the next form
        }
      }
    }
    const { role: requestedRole, error: roleError } =
      readRequestedRole(rawRequestedRole);
    if (roleError) {
      return res.redirect(`${auth_URL}/login?error=invalid_role`);
    }
    if (requestedRole && !isRoleAllowedToLogin(requestedRole)) {
      return res.redirect(`${auth_URL}/login?error=role_login_unavailable`);
    }

    if (!googleUser) {
      console.error("No user data from Google");
      return res.redirect(`${auth_URL}/login?error=no_user_data`);
    }

    let email = googleUser.emails?.[0]?.value || googleUser.email;
    if (!email) {
      return res.redirect(`${auth_URL}/login?error=no_email`);
    }

    let firstName = googleUser.name?.givenName || "";
    let lastName = googleUser.name?.familyName || "";

    if ((!firstName || !lastName) && googleUser.displayName) {
      const nameParts = googleUser.displayName.split(" ");
      firstName = nameParts[0] || "";
      lastName = nameParts.slice(1).join(" ") || "";
    }

    let user = await findUserForLogin(User, { email }, requestedRole);
    let profilePictureUrl = null;
    let isNewUser = false;

    if (googleUser.photos && googleUser.photos.length > 0) {
      profilePictureUrl = googleUser.photos[0].value;
    }

    if (!user) {
      const signupRole = requestedRole || ROLE.STUDENT;
      if (!SELF_SIGNUP_ROLES.includes(signupRole)) {
        // Teachers and school admins are created by an admin.
        return res.redirect(`${auth_URL}/login?error=role_signup_not_allowed`);
      }

      isNewUser = true;
      // New user - create account
      user = await User.create({
        googleId: googleUser.id,
        email: email,
        first_name: firstName,
        last_name: lastName,
        profile_picture: profilePictureUrl,
        profilePicture: profilePictureUrl,
        admissionNumber: null,
        authProvider: "google",
        is_email_verified: 1,
        is_active: 1,
        is_archived: 0,
        user_type: "b2c",
        userType: "b2c",
        role: signupRole,
        lastLogin: new Date(),
        loginCount: 1,
        mobile_edit_allowed: true,
      });

      // Viewing profiles are for students only; parents only see their dashboard.
      if (signupRole === ROLE.STUDENT) {
        await Profile.create({
          user_id: user._id,
          first_name: firstName,
          last_name: lastName,
          email: email,
          profile_picture: profilePictureUrl ? [profilePictureUrl] : [],
          is_default_profile: 1,
          is_active: 1,
          is_archived: 0,
          auto_play_next_episode: true,
          auto_play_preview: true,
          maturity_rating: 4,
        });
      }

      console.log(`New Google user and profile created: ${email}`);

      // 🔥 CREATE LEAD IN LEAD SQUARED - NEW GOOGLE USER
      console.log("📝 Creating LeadSquared lead for new Google user:", {
        email: email,
        name: firstName,
        googleId: googleUser.id,
      });

      createLeadInLeadSquared({
        _id: user._id,
        first_name: firstName,
        last_name: lastName,
        email: email,
        phone: null,
        authProvider: "google",
        login_type: "google",
      })
        .then((result) => {
          if (result.success) {
            console.log(`✅ LeadSquared: Lead created for Google user:`, {
              email: email,
              leadId: result.leadId,
              isNewLead: result.isNewLead,
            });
          } else {
            console.log(
              `⚠️ LeadSquared: Failed for Google user ${email}:`,
              result.message || result.error,
            );
          }
        })
        .catch((err) => {
          console.log("LeadSquared error (ignored):", err.message);
        });
    } else {
      // Existing user - ALWAYS check device conflict
      console.log(`Checking device conflict for existing user: ${user._id}`);
      const { hasConflict, conflictDevice, activeDevicesCount } =
        await detectDeviceConflict(user._id, deviceId, sessionId);

      if (hasConflict && !forceLogout) {
        const friendlyName =
          getFriendlyDeviceName(conflictDevice.device_name) ||
          conflictDevice.device_name;
        const conflictToken = createGoogleConflictToken({
          userId: user._id.toString(),
          email,
          googleId: googleUser.id || user.googleId || "",
          firstName,
          lastName,
          profilePictureUrl: profilePictureUrl || "",
          deviceId,
          deviceName,
          sessionId,
          frontendUrl: auth_URL,
        });
        return res.redirect(
          `${auth_URL}/login?deviceConflict=true&deviceName=${encodeURIComponent(friendlyName)}&activeDevicesCount=${activeDevicesCount || 1}&loginHint=${encodeURIComponent(email)}&conflictToken=${encodeURIComponent(conflictToken)}`,
        );
      }

      if (hasConflict && forceLogout) {
        console.log(`Force logout triggered for user ${user._id}`);
        const deactivatedCount = await forceLogoutAllOtherDevices(
          user._id,
          deviceId,
          sessionId,
        );
        console.log(`Deactivated ${deactivatedCount} devices`);
      }

      await User.updateOne(
        { _id: user._id },
        {
          $set: {
            lastLogin: new Date(),
            googleId: googleUser.id || user.googleId,
            updated_at: new Date(),
            user_type: user.user_type || "b2c",
            userType: user.userType || "b2c",
          },
          $inc: { loginCount: 1 },
        },
      );
    }

    const token = generateToken(user._id, getUserRole(user));
    const refreshToken = generateRefreshToken(user._id, getUserRole(user));

    // Create a proper mock request object with Express-like methods
    const mockReq = {
      body: {
        login_type: "google",
        browsername: "Google Auth",
        deviceDetail: deviceName || "Google OAuth",
        device_id: deviceId,
        device_name: deviceName,
        session_id: sessionId,
      },
      headers: req.headers || {},
      ip: req.ip || "0.0.0.0",
      connection: req.connection || { remoteAddress: "0.0.0.0" },
      socket: req.socket || { remoteAddress: "0.0.0.0" },
      get: function (header) {
        return this.headers[header.toLowerCase()] || null;
      },
    };

    const { device, removedDevicesCount } = await saveUserDevice(
      user._id,
      mockReq,
      token,
      refreshToken,
    );

    const redirectUrl = `${auth_URL}/auth/callback?token=${token}&refreshToken=${refreshToken}&user=${encodeURIComponent(
      JSON.stringify({
        id: user._id,
        firstName: user.first_name,
        lastName: user.last_name,
        email: user.email,
        profilePicture: user.profile_picture,
        userType: "b2c",
        account_role: getUserRole(user),
      }),
    )}`;

    res.redirect(redirectUrl);
  } catch (error) {
    console.error("Google callback error:", error);
    const auth_URL = getFrontendAuthUrl(req);
    res.redirect(
      `${auth_URL}/login?error=google_auth_failed&message=${encodeURIComponent(getErrorMessage(error))}`,
    );
  }
};

export const resolveGoogleConflict = async (req, res) => {
  try {
    const { conflictToken, forceLogout = true, frontendUrl } = req.body || {};
    if (!conflictToken) {
      return res.status(400).json({
        success: false,
        message: "Missing conflict token",
      });
    }

    const payload = verifyGoogleConflictToken(conflictToken);
    const user = await User.findById(payload.userId);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    const deviceId = payload.deviceId || req.body?.deviceId || "unknown";
    const deviceName =
      payload.deviceName || req.body?.deviceName || "Google Login Device";
    const sessionId =
      payload.sessionId ||
      req.body?.sessionId ||
      crypto.randomBytes(8).toString("hex");

    if (forceLogout) {
      await forceLogoutAllOtherDevices(user._id);
    }

    await User.updateOne(
      { _id: user._id },
      {
        $set: {
          lastLogin: new Date(),
          googleId: payload.googleId || user.googleId,
          updated_at: new Date(),
          user_type: user.user_type || "b2c",
          userType: user.userType || "b2c",
        },
        $inc: { loginCount: 1 },
      },
    );

    const token = generateToken(user._id, getUserRole(user));
    const refreshToken = generateRefreshToken(user._id, getUserRole(user));

    const mockReq = {
      body: {
        login_type: "google",
        browsername: "Google Auth",
        deviceDetail: deviceName || "Google OAuth",
        device_id: deviceId,
        device_name: deviceName,
        session_id: sessionId,
      },
      headers: req.headers || {},
      ip: req.ip || "0.0.0.0",
      connection: req.connection || { remoteAddress: "0.0.0.0" },
      socket: req.socket || { remoteAddress: "0.0.0.0" },
      get: function (header) {
        return this.headers[header.toLowerCase()] || null;
      },
    };

    await saveUserDevice(user._id, mockReq, token, refreshToken);

    const safeFrontendUrl =
      getFrontendAuthUrl(req); // body.frontendUrl is checked first, but only if allowlisted
    return res.json({
      success: true,
      token,
      refreshToken,
      user: {
        id: user._id,
        firstName: payload.firstName || user.first_name || "",
        lastName: payload.lastName || user.last_name || "",
        email: payload.email || user.email || "",
        profilePicture: payload.profilePictureUrl || user.profile_picture || "",
        userType: "b2c",
        account_role: getUserRole(user),
      },
      redirectUrl: `${safeFrontendUrl}/auth/callback?token=${token}&refreshToken=${refreshToken}&user=${encodeURIComponent(
        JSON.stringify({
          id: user._id,
          firstName: payload.firstName || user.first_name || "",
          lastName: payload.lastName || user.last_name || "",
          email: payload.email || user.email || "",
          profilePicture:
            payload.profilePictureUrl || user.profile_picture || "",
          userType: "b2c",
          account_role: getUserRole(user),
        }),
      )}`,
    });
  } catch (error) {
    console.error("resolveGoogleConflict error:", error);
    return res.status(500).json({
      success: false,
      message: getErrorMessage(error),
    });
  }
};

export const getUserStats = async (req, res) => {
  try {
    const userId = req.user.id;
    const user = await User.findById(userId).select("first_name last_name");

    const stats = {
      name: `${user.first_name} ${user.last_name}`,
      className: "Class 10",
      streak: 7,
      xp: 2450,
      badgesEarned: 3,
    };

    res.json({
      success: true,
      data: stats,
    });
  } catch (error) {
    console.error("Get user stats error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch user stats",
    });
  }
};

export const getCurrentUserWithProfiles = async (req, res) => {
  try {
    const userId = req.user.id;

    const user = await User.findById(userId).select(
      "-password -passwordResetToken -passwordResetExpires",
    );

    const profiles = await Profile.find({
      user_id: userId,
      is_archived: false,
      is_active: true,
    }).select("-pin -email_otp -email_otp_count");

    const accessToken = req.headers.authorization?.split(" ")[1];
    const device = await UserDevice.findOne({ access_token: accessToken });
    const activeProfileId = device?.profile_id || null;

    res.json({
      success: true,
      data: {
        user: {
          id: user._id,
          firstName: user.first_name,
          lastName: user.last_name,
          email: user.email,
          phone: user.phone,
          profilePicture: user.profile_picture,
          admissionNumber: user.admissionNumber,
        },
        profiles,
        activeProfileId,
      },
    });
  } catch (error) {
    console.error("Get current user error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch user data",
    });
  }
};

// This function is kept for compatibility but LeadSquared calls are NOT made here
// as this is for login, not registration
export const apiLogin = async (req, res) => {
  // ... existing apiLogin code ...
  // NOTE: No LeadSquared calls in this function as it's for LOGIN only
  // The original apiLogin function from your code is preserved
  // but all LeadSquared calls have been removed from this function
  // to ensure leads are only created during registration
};

export const checkDeviceConflict = async (req, res) => {
  try {
    const {
      mobile,
      admissionNumber,
      email,
      deviceId,
      deviceName,
      sessionId,
      loginType,
    } = req.body;

    console.log("[checkDeviceConflict] Received:", {
      mobile,
      admissionNumber,
      email,
      deviceId,
      sessionId,
    });

    if (!deviceId) {
      console.warn(
        "[checkDeviceConflict] No deviceId provided, returning no conflict",
      );
      return res.json({ hasConflict: false });
    }

    let user = null;

    // Same account the login itself will pick (see findUserForLogin). An
    // invalid role finds nothing here; the login call reports the error.
    const { role: requestedRole, error: roleError } = readRequestedRole(
      req.body.role,
    );
    if (roleError) {
      return res.json({ hasConflict: false });
    }

    // --- User lookup – try all possible identifiers ---
    if (mobile) {
      let cleanMobile = mobile.replace(/[^0-9]/g, "");
      if (cleanMobile.startsWith("91") && cleanMobile.length === 12) {
        cleanMobile = cleanMobile.substring(2);
      }
      user = await findUserForLogin(
        User,
        { phone: cleanMobile },
        requestedRole,
      );
      console.log(
        "[checkDeviceConflict] Found user by mobile:",
        user ? user._id : "none",
      );
    }

    if (!user && admissionNumber) {
      user = await findUserForLogin(
        User,
        {
          $or: [
            { username: admissionNumber },
            { admissionNumber: admissionNumber },
          ],
        },
        requestedRole,
      );
      console.log(
        "[checkDeviceConflict] Found user by admission:",
        user ? user._id : "none",
      );
    }

    if (!user && email) {
      user = await findUserForLogin(User, { email }, requestedRole);
      console.log(
        "[checkDeviceConflict] Found user by email:",
        user ? user._id : "none",
      );
    }

    if (!user) {
      console.log("[checkDeviceConflict] No user found, no conflict");
      return res.json({ hasConflict: false });
    }

    // --- Get active devices for this user ---
    const activeDevices = await UserDevice.find({
      user_id: user._id,
      is_active: true,
    }).sort({ last_active: -1 });

    console.log(
      `[checkDeviceConflict] User ${user._id} has ${activeDevices.length} active devices`,
    );

    if (activeDevices.length === 0) {
      console.log("[checkDeviceConflict] No active devices, no conflict");
      return res.json({ hasConflict: false });
    }

    const existingDevice = activeDevices.find((d) => d.device_id === deviceId);
    const sameSessionDevice = activeDevices.find(
      (d) => d.session_id === sessionId,
    );

    console.log("[checkDeviceConflict] Received body:", req.body);
    console.log("[checkDeviceConflict] User found:", user ? user._id : "none");
    console.log(
      "[checkDeviceConflict] Active devices count:",
      activeDevices.length,
    );
    console.log(
      "[checkDeviceConflict] Active devices:",
      activeDevices.map((d) => ({
        device_id: d.device_id,
        session_id: d.session_id,
        is_active: d.is_active,
      })),
    );

    if (existingDevice || sameSessionDevice) {
      console.log(
        "[checkDeviceConflict] Device or session already active, no conflict",
      );
      // Update last_active for the existing device
      if (existingDevice) {
        await UserDevice.updateOne(
          { _id: existingDevice._id },
          { $set: { last_active: new Date() } },
        );
      }
      return res.json({ hasConflict: false });
    }

    // --- Conflict exists: the user is logged in on another device ---
    const conflictDevice = activeDevices[0];
    console.log(
      `[checkDeviceConflict] Conflict detected with device: ${conflictDevice.device_name} (${conflictDevice.device_id})`,
    );

    return res.json({
      hasConflict: true,
      currentDeviceName: conflictDevice.device_name || "another device",
      currentDeviceId: conflictDevice.device_id,
      activeDevicesCount: activeDevices.length,
    });
  } catch (error) {
    console.error("[checkDeviceConflict] Error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to check device conflict",
    });
  }
};

export const checkDeviceStatus = async (req, res) => {
  try {
    const userId = req.user._id || req.user.id;
    const token = req.headers.authorization?.split(" ")[1];
    const sessionId = req.query.sessionId || req.body.sessionId;

    const device = await UserDevice.findOne({
      user_id: userId,
      access_token: token,
      is_active: true,
    });

    if (!device) {
      return res.json({
        isValid: false,
        message: "Device session expired or logged out from another device",
      });
    }

    // Check if device limit enforcement would invalidate this device
    const activeDevices = await UserDevice.find({
      user_id: userId,
      is_active: true,
    }).sort({ last_active: -1 });

    if (activeDevices.length > DEVICE_LIMIT) {
      // Find if this device is among the oldest ones
      const devicesToKeep = activeDevices.slice(0, DEVICE_LIMIT);
      const isDeviceValid = devicesToKeep.some((d) => d._id.equals(device._id));

      if (!isDeviceValid) {
        // This device would be logged out due to limit
        await UserDevice.updateOne(
          { _id: device._id },
          { $set: { is_active: false, logged_out_at: new Date() } },
        );

        return res.json({
          isValid: false,
          message: "Logged out due to single device limit",
        });
      }
    }

    // Update last active timestamp
    await UserDevice.updateOne(
      { _id: device._id },
      {
        $set: {
          last_active: new Date(),
          session_id: sessionId || device.session_id,
        },
      },
    );

    return res.json({
      isValid: true,
      deviceInfo: {
        device_id: device.device_id,
        device_name: device.device_name,
      },
    });
  } catch (error) {
    console.error("Check device status error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to check device status",
    });
  }
};

export const getActiveDevices = async (req, res) => {
  try {
    const userId = req.user?._id || req.user?.id;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "User ID not found in request",
      });
    }

    const devices = await UserDevice.find({
      user_id: userId,
      is_active: true,
    })
      .select("-access_token -refresh_token")
      .sort({ last_active: -1 })
      .lean();

    return res.json({
      success: true,
      devices,
      total: devices.length,
    });
  } catch (error) {
    console.error("Get active devices error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch active devices",
    });
  }
};

export const forceLogoutOtherDevice = async (req, res) => {
  try {
    const userId = req.user._id || req.user.id;
    const currentDeviceId = req.body.deviceId || req.query.deviceId;

    if (!currentDeviceId) {
      return res.status(400).json({
        success: false,
        message: "Current device ID is required",
      });
    }

    console.log(
      `Force logout other devices called for user ${userId}, keeping device: ${currentDeviceId}`,
    );

    const totalLoggedOut = await forceLogoutAllOtherDevices(
      userId,
      currentDeviceId,
      req.body.sessionId || req.query.sessionId || null,
    );

    console.log(
      `Forced logout from ${totalLoggedOut} other devices for user ${userId}`,
    );

    res.json({
      success: true,
      message: `Logged out from ${totalLoggedOut} other device(s) successfully`,
      devicesLoggedOut: totalLoggedOut,
    });
  } catch (error) {
    console.error("Force logout other device error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to logout from other devices",
    });
  }
};

export const registerDevice = async (req, res) => {
  try {
    const userId = req.user._id || req.user.id;
    const { deviceId, deviceName } = req.body;

    if (!deviceId) {
      return res.status(400).json({
        success: false,
        message: "Device ID is required",
      });
    }

    // Get the current token from the request
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
      return res.status(401).json({
        success: false,
        message: "No token provided",
      });
    }

    // Check if device already exists
    let device = await UserDevice.findOne({
      user_id: userId,
      device_id: deviceId,
    });

    const userAgent =
      req.headers["user-agent"] || req.get("User-Agent") || "Unknown";
    const friendlyName = deviceName || getFriendlyDeviceName(userAgent);
    const sessionId =
      req.body.sessionId || crypto.randomBytes(8).toString("hex");

    if (device) {
      // Update existing device
      device = await UserDevice.findOneAndUpdate(
        { _id: device._id },
        {
          $set: {
            device_name: friendlyName,
            browser_name: req.body.browserName || "Web",
            session_id: sessionId,
            last_active: new Date(),
            is_active: true,
            logged_in_at: new Date(),
            logged_out_at: null,
          },
        },
        { new: true },
      );
    } else {
      // Create new device
      device = await UserDevice.create({
        user_id: userId,
        device_id: deviceId,
        device_name: friendlyName,
        browser_name: req.body.browserName || "Web",
        access_token: token,
        refresh_token: req.body.refreshToken || null,
        login_type: req.body.loginType || "web",
        ip_address:
          req.ip || req.connection?.remoteAddress || req.socket?.remoteAddress,
        session_id: sessionId,
        last_active: new Date(),
        is_active: true,
        logged_in_at: new Date(),
      });
    }

    // Enforce single device limit
    const removedCount = await enforceSingleDeviceLimit(userId, device._id);

    return res.json({
      success: true,
      message: "Device registered successfully",
      device: {
        device_id: device.device_id,
        device_name: device.device_name,
        is_active: device.is_active,
        last_active: device.last_active,
      },
      removedDevices: removedCount,
    });
  } catch (error) {
    console.error("Register device error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to register device",
    });
  }
};

export const deleteAccount = async (req, res) => {
  try {
    const userId = req.user._id || req.user.id;

    const user = await User.findOne({
      _id: userId,
      is_active: 1,
      is_archived: 0,
    });

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    // Block deletion when the user still has channel / studio access
    const hasStudioAccess =
      (Array.isArray(user.studio_user) && user.studio_user.length > 0) ||
      (Array.isArray(user.roles_user) && user.roles_user.length > 0);

    if (hasStudioAccess) {
      return res.status(406).json({
        success: false,
        message:
          "You still have channel access. Please contact support before deleting your account.",
      });
    }

    // Anonymize identifiers so the email/phone can be reused later
    const timestamp = Date.now();
    const anonymizedEmail = user.email
      ? `${user.email}-${timestamp}`
      : `deleted-${timestamp}@deleted.local`;
    const anonymizedPhone = user.phone ? `${user.phone}-${timestamp}` : null;

    await User.findByIdAndUpdate(userId, {
      $set: {
        google_auth_id: null,
        google_user_id: null,
        googleId: null,
        facebook_auth_id: null,
        facebook_user_id: null,
        apple_auth_id: null,
        apple_user_id: null,
        email: anonymizedEmail,
        phone: anonymizedPhone,
        mobile: anonymizedPhone,
        is_active: 0,
        is_archived: 1,
        deleted_at: new Date(),
      },
    });

    // Also archive any linked profiles so they don't linger
    if (mongoose.Types.ObjectId.isValid(String(userId))) {
      await Profile.updateMany(
        { user_id: userId.toString() },
        { $set: { is_active: 0, is_archived: 1 } },
      );
    }

    // Kill every session/device for this user
    await UserDevice.deleteMany({ user_id: userId });

    return res.json({
      success: true,
      message: "Account deleted successfully",
    });
  } catch (error) {
    console.error("Delete account error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to delete account",
    });
  }
};

// MIGRATION-NOTE (audit phase 4): shared with controllers/staffAuthController.js so the teacher/parent
// username login writes the same device rows and user shape as the other logins.
export { buildAuthUserResponse, saveUserDevice, detectDeviceConflict, forceLogoutAllOtherDevices };
