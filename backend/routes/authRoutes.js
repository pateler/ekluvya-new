import express from "express";
import passport from "passport";
import { googleAuthConfigured } from "../lib/passport.js";
import * as authController from "../controllers/authController.js";
import { protect } from "../middleware/authMiddleware.js";
import { requireRole } from "../middleware/rbac.js";
import validateBody from "../config/validator.js";
import { Validation } from "../middleware/validation.js";
import multer from "multer";
import path from "path";
import crypto from "crypto";
import rateLimit from "express-rate-limit";
import { authLimiter } from "../middleware/rateLimiters.js";

const router = express.Router();
router.use(express.json());
router.use(express.urlencoded({ extended: true }));

// per-IP limit on every POST under /api/auth (signup, login, refresh, device and
// Studio sessions). The OTP and password-reset routes keep their own, stricter limiters below.
router.use((req, res, next) => (req.method === "POST" ? authLimiter(req, res, next) : next()));
const storage = multer.memoryStorage();
const upload = multer({
  storage: storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
  fileFilter: (req, file, cb) => {
    const allowedTypes = /jpeg|jpg|png|webp|gif/;
    const extname = allowedTypes.test(
      path.extname(file.originalname).toLowerCase(),
    );
    const mimetype = allowedTypes.test(file.mimetype);
    if (mimetype && extname) {
      return cb(null, true);
    } else {
      cb(new Error("Only image files are allowed"));
    }
  },
});

const DEFAULT_FRONTEND_URL =
  process.env.PRODUCTION_URL ||
  process.env.FRONTEND_URL

const normalizeBaseUrl = (value) => {
  if (!value || typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  try {
    return new URL(trimmed).origin;
  } catch {
    if (trimmed.startsWith("/")) return null;
    return trimmed.replace(/\/+$/, "");
  }
};

const getFrontendAuthUrl = (req) => {
  const candidates = [
    req?.session?.pendingFrontendUrl,
    req?.query?.frontendUrl,
    req?.headers?.origin,
    req?.headers?.referer,
    process.env.FRONTEND_URL,
    process.env.PRODUCTION_URL,
  ];

  for (const candidate of candidates) {
    const normalized = normalizeBaseUrl(candidate);
    if (normalized) {
      return normalized;
    }
  }

  return DEFAULT_FRONTEND_URL;
};

const getErrorMessage = (err, fallback = "Google authentication failed") => {
  if (!err) return fallback;
  if (typeof err === "string" && err.trim()) return err;
  if (err.message && String(err.message).trim()) return err.message;
  if (err.info && String(err.info).trim()) return err.info;
  return fallback;
};

// shortcut: in-memory counters are per process and reset on restart; switch to a
// shared store if the API runs on more than one instance.
const MIN = 60 * 1000;
const limiter = (windowMs, limit, keyGenerator) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { success: false, message: "Too many attempts. Please try again later." },
    ...(keyGenerator ? { keyGenerator } : {}),
  });
// Keyed by target number/account so a school's shared IP doesn't lock out a whole class.
const byMobile = (req) =>
  `mobile:${String(req.body?.mobile || "").replace(/[^0-9]/g, "").slice(-10)}`;
const byLogin = (req) =>
  `login:${String(req.body?.username || req.body?.admissionNumber || "").trim().toLowerCase()}`;
const otpSendPerMobile = limiter(15 * MIN, 5, byMobile);
const otpSendPerIp = limiter(60 * MIN, 50);
const otpVerifyPerMobile = limiter(15 * MIN, 10, byMobile);
const admissionLoginPerAccount = limiter(15 * MIN, 10, byLogin);
const passwordResetPerIp = limiter(60 * MIN, 20);

// Local auth routes
router.post("/send-otp", otpSendPerIp, otpSendPerMobile, authController.sendOtp);
router.post("/verify-otp", otpVerifyPerMobile, authController.verifyOtp);
router.post("/resend-otp", otpSendPerIp, otpSendPerMobile, authController.resendOtp);
router.post(
  "/signup",
  upload.single("profilePicture"),
  authController.completeSignup,
);
router.post("/email-signup", authController.emailSignup);
router.post("/check-mobile", protect, authController.checkMobileAvailability);
router.post("/email-login", authController.emailLogin);
// Creating a school admin needs either the SCHOOL_ADMIN_CREATE_KEY env value in the
// x-admin-key header (scripts / Postman) or a signed-in admin account. With
// neither, or with a wrong key, the answer is 403.
const forbidden = (res) =>
  res.status(403).json({ success: false, message: "You are not allowed to do this" });
const createKeyMatches = (sent) => {
  const expected = process.env.SCHOOL_ADMIN_CREATE_KEY || "";
  if (!expected || typeof sent !== "string" || sent === "") return false;
  // Hashing first gives equal lengths, so the comparison takes constant time.
  const digest = (value) => crypto.createHash("sha256").update(value).digest();
  return crypto.timingSafeEqual(digest(sent), digest(expected));
};
const requireAdminRole = requireRole("admin");
const requireAdminOrCreateKey = (req, res, next) => {
  const sentKey = req.get("x-admin-key");
  if (sentKey !== undefined) {
    return createKeyMatches(sentKey) ? next() : forbidden(res);
  }
  if (req.headers.authorization?.startsWith("Bearer ")) {
    return protect(req, res, () => requireAdminRole(req, res, next));
  }
  return forbidden(res);
};
// Limits key guessing.
const schoolAdminCreatePerIp = limiter(60 * MIN, 20);
router.post(
  "/schooladmin/create",
  schoolAdminCreatePerIp,
  requireAdminOrCreateKey,
  authController.createSchoolAdmin,
);
router.post("/phone-signup", authController.phoneSignup);
router.post("/phone-login", authController.phoneLogin);
router.post("/admission-login", admissionLoginPerAccount, authController.admissionLogin);
router.post("/forgot-password", passwordResetPerIp, authController.forgotPassword);
router.post("/reset-password", passwordResetPerIp, authController.resetPassword);
router.post("/change-password", protect, authController.changePassword);
router.post("/logout-all", protect, authController.logoutAllDevices);
router.delete("/delete-account", protect, authController.deleteAccount);
router.post(
  "/login",
  Validation(validateBody.adminuser.login),
  authController.apiLogin,
);
router.post(
  "/first-time-password-change",
  protect,
  authController.firstTimePasswordChange,
);
router.get("/profile", protect, authController.getProfile);
router.post(
  "/walkthrough-shown",
  protect,
  authController.markWalkthroughShown,
);
router.post("/studio-login", authController.loginToStudio);
router.post("/studio-session", protect, authController.getStudioSession);
router.post("/frontend-session", authController.getFrontendSessionFromStudio);
router.post(
  "/update-profile",
  protect,
  upload.single("profile_picture"),
  authController.updateProfile,
);
router.post("/logout", protect, authController.logout);
router.post("/refresh-token", authController.refreshToken);
router.post(
  "/profile-email-verify",
  protect,
  authController.verifyProfileEmail,
);
router.post(
  "/profile-phone-verify",
  protect,
  authController.verifyProfilePhone,
);

router.post("/check-device-conflict", authController.checkDeviceConflict);
router.get("/check-device-status", protect, authController.checkDeviceStatus);
router.get("/active-devices", protect, authController.getActiveDevices);
router.post("/register-device", protect, authController.registerDevice);
router.post(
  "/force-logout-other-device",
  protect,
  authController.forceLogoutOtherDevice,
);

router.get("/user-stats", protect, authController.getUserStats);
router.get(
  "/me-with-profiles",
  protect,
  authController.getCurrentUserWithProfiles,
);

// 503 instead of passport's "Unknown authentication strategy" 500 when Google is not set up.
const requireGoogleAuth = (req, res, next) =>
  googleAuthConfigured()
    ? next()
    : res.status(503).json({ success: false, message: "Google sign-in is not configured" });

router.get("/google", requireGoogleAuth, (req, res, next) => {
  console.log("Google auth initiated");
  // query logging removed (the OAuth state carries session and device ids). The
  // session id is also no longer logged below.

  const prompt = req.query.prompt || "select_account";
  const action = req.query.action || "signin";

  // Parse device info from state parameter
  let deviceId, deviceName, sessionId, forceLogout;
  if (req.query.state) {
    try {
      const stateData = JSON.parse(decodeURIComponent(req.query.state));
      deviceId = stateData.deviceId;
      deviceName = stateData.deviceName || "Unknown Device";
      sessionId = stateData.sessionId;
      forceLogout = stateData.forceLogout === true;
      if (stateData.frontendUrl) {
        req.session.pendingFrontendUrl = stateData.frontendUrl;
      }
      console.log("Parsed state data:", {
        deviceId,
        deviceName,
        forceLogout,
      });
    } catch (e) {
      console.log("Failed to parse state data:", e);
    }
  }

  // Store device info in session for callback
  if (deviceId && req.session) {
    req.session.pendingDeviceId = deviceId;
    req.session.pendingDeviceName = deviceName || "Unknown Device";
    req.session.pendingSessionId =
      sessionId || crypto.randomBytes(8).toString("hex");
    req.session.pendingForceLogout = forceLogout || false;
  }

  console.log(`Google auth with prompt: ${prompt}, action: ${action}`);

  passport.authenticate("google", {
    scope: ["profile", "email"],
    session: true,
    prompt: prompt,
    state: req.query.state,
  })(req, res, next);
});

router.get("/google/callback", requireGoogleAuth, (req, res, next) => {
  console.log("Google callback received");
  let stateFrontendUrl = null;
  try {
    if (req.query?.state) {
      const stateData = JSON.parse(decodeURIComponent(req.query.state));
      stateFrontendUrl = stateData?.frontendUrl || null;
      if (stateFrontendUrl) {
        req.query.frontendUrl = stateFrontendUrl;
        if (req.session) {
          req.session.pendingFrontendUrl = stateFrontendUrl;
        }
      }
    }
  } catch {
    stateFrontendUrl = null;
  }

  const auth_URL = getFrontendAuthUrl(req);

  // Retrieve device info from session
  const deviceId = req.session?.pendingDeviceId;
  const deviceName = req.session?.pendingDeviceName || "Google Login Device";
  const sessionId =
    req.session?.pendingSessionId || crypto.randomBytes(8).toString("hex");
  const forceLogout = req.session?.pendingForceLogout || false;

  console.log("Retrieved from session:", {
    deviceId,
    deviceName,
    forceLogout,
  });

  // Clear session data after retrieval
  if (req.session) {
    delete req.session.pendingDeviceId;
    delete req.session.pendingDeviceName;
    delete req.session.pendingSessionId;
    delete req.session.pendingForceLogout;
    delete req.session.pendingFrontendUrl;
  }

  passport.authenticate(
    "google",
    {
      failureRedirect: `${auth_URL}/login?error=google_auth_failed`,
      session: false,
    },
    (err, user, info) => {
      console.log("Passport authenticate callback:", {
        err: err?.message,
        user: user?.id,
        hasDeviceId: !!deviceId,
        deviceName: deviceName,
        forceLogout: forceLogout,
      });

      if (err) {
        console.error("Authentication error:", err);
        return res.redirect(
          `${auth_URL}/login?error=auth_failed&message=${encodeURIComponent(getErrorMessage(err))}`,
        );
      }

      if (!user) {
        console.error("No user returned from Google");
        return res.redirect(`${auth_URL}/login?error=no_user`);
      }

      // Create a new request object with the data we need
      const modifiedReq = {
        ...req,
        body: {
          ...req.body,
          deviceId: deviceId || "unknown",
          deviceName: deviceName || "Google Login Device",
          sessionId: sessionId || crypto.randomBytes(8).toString("hex"),
          forceLogout: forceLogout || false,
          frontendUrl:
            stateFrontendUrl || req.session?.pendingFrontendUrl || null,
        },
        forceLogout: forceLogout || false,
        deviceId: deviceId || "unknown",
        deviceName: deviceName || "Google Login Device",
        sessionId: sessionId || crypto.randomBytes(8).toString("hex"),
        user: user,
      };

      authController.googleCallback(modifiedReq, res);
    },
  )(req, res, next);
});

router.post("/google/resolve-conflict", authController.resolveGoogleConflict);

export default router;
