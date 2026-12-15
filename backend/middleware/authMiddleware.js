import jwt from "jsonwebtoken";
import User from "../models/User.js";
import UserDevice from "../models/UserDevice.js";
import Profile from "../models/Profile.js";
import mongoose from "mongoose";
import { normalizeRole, getUserRole, isValidRole } from "../lib/roles.js";
import { verifyV1Access } from "../lib/v1Session.js";

// old routes also accept a signed-in user of the new site, i.e. the
// `ek_access` cookie (or a Bearer token signed with JWT_ACCESS_SECRET) whose session is still live
// (lib/v1Session.js). Additive: an old Bearer token is checked first, exactly as before. Cookie-based
// writes are covered by the CSRF origin check in middleware/csrf.js.
export const bridgeV1 = async (token, { lean = false } = {}) => {
  const session = await verifyV1Access(token);
  if (!session) return null;
  const query = User.findById(session.decoded.sub).select("-password -refreshTokenHashes -v1SessionIds");
  const user = lean ? await query.lean() : await query;
  return user ? { user, decoded: session.decoded } : null;
};

const attachV1 = (req, { user }) => {
  req.user = user;
  req.userRole = getUserRole(user);
  req.authSource = "v1";
  req.isTempToken = false;
};

// A token issued with a role is only valid while the account still has that role.
// Tokens without a role claim (all tokens issued before roles existed) are accepted.
const tokenRoleMatches = (decoded, user) =>
  !decoded?.role || normalizeRole(decoded.role) === getUserRole(user);

// last_active only orders a user's devices, so it is refreshed at most once a minute
// per device and never holds up the request.
const LAST_ACTIVE_REFRESH_MS = 60 * 1000;
const lastTouched = new Map();
const touchDevice = (device) => {
  const id = String(device._id);
  const now = Date.now();
  const stored = device.last_active
    ? new Date(device.last_active).getTime()
    : 0;
  const last = Math.max(lastTouched.get(id) || 0, stored || 0);
  if (now - last < LAST_ACTIVE_REFRESH_MS) return;
  if (lastTouched.size > 5000) lastTouched.clear();
  lastTouched.set(id, now);
  UserDevice.updateOne(
    { _id: device._id },
    { $set: { last_active: new Date(now) } },
  ).catch((error) => {
    console.error("Failed to update device last_active:", error.message);
  });
};

export const protect = async (req, res, next) => {
  try {
    let token;

    if (
      req.headers.authorization &&
      req.headers.authorization.startsWith("Bearer")
    ) {
      token = req.headers.authorization.split(" ")[1];
    }

    if (!token) {
      const bridged = req.cookies?.ek_access ? await bridgeV1(req.cookies.ek_access) : null;
      if (bridged) {
        attachV1(req, bridged);
        return next();
      }
      return res.status(401).json({
        success: false,
        message: "Not authorized, no token",
      });
    }

    try {
      // Verify token
      let decoded;
      try {
        decoded = jwt.verify(token, process.env.JWT_SECRET);
      } catch (legacyError) {
        // Not an old-site token: it may be a new-site Bearer token.
        const bridged = await bridgeV1(token);
        if (bridged) {
          attachV1(req, bridged);
          return next();
        }
        throw legacyError;
      }

      // Check if this is a temporary password change token
      const isTempToken = decoded.purpose === "password_change";
      // A must-change-password token is only good for setting the new password.
      if (
        isTempToken &&
        req.originalUrl.split("?")[0] !== "/api/auth/first-time-password-change"
      ) {
        return res.status(403).json({
          success: false,
          message: "Please change your password to continue",
        });
      }

      // Get user from database
      const user = await User.findById(decoded.id).select("-password");

      if (!user) {
        return res.status(401).json({
          success: false,
          message: "User not found",
        });
      }

      if (!tokenRoleMatches(decoded, user)) {
        return res.status(401).json({
          success: false,
          message: "Your access changed, please sign in again",
        });
      }

      // --- NEW: Verify that the token belongs to an active device ---
      // Skip device check for temporary tokens (password change flow)
      if (!isTempToken) {
        const device = await UserDevice.findOne({
          access_token: token,
          user_id: user._id,
          is_active: true,
        });

        if (!device) {
          return res.status(401).json({
            success: false,
            message: "Session expired or logged out from another device",
          });
        }

        touchDevice(device);

        req.device = device; // Attach device to request for later use
      }

      // Attach user to request
      req.user = user;
      // Role kept off req.user (a Mongoose document) so it is never saved by accident.
      req.userRole = getUserRole(user);
      req.isTempToken = isTempToken; // Flag for temporary token

      next();
    } catch (error) {
      return res.status(401).json({
        success: false,
        message: "Not authorized, token failed",
        error: error.message,
      });
    }
  } catch (error) {
    console.error("Auth middleware error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
};

// Optional auth middleware (doesn't require auth but uses if available)
export const optionalAuth = async (req, res, next) => {
  let token;

  if (
    req.headers.authorization &&
    req.headers.authorization.startsWith("Bearer")
  ) {
    token = req.headers.authorization.split(" ")[1];
  } else if (
    // a token in the query string leaks into logs and Referer headers, so it is
    // only read when ALLOW_QUERY_TOKEN=true (default false). Set it if an old video player needs it.
    String(process.env.ALLOW_QUERY_TOKEN || "").toLowerCase() === "true" &&
    req.query.authorization
  ) {
    token = req.query.authorization;
  }

  if (!token && req.cookies?.ek_access) {
    try {
      const bridged = await bridgeV1(req.cookies.ek_access, { lean: true });
      if (bridged) {
        req.user = bridged.user;
        req.authUser = bridged.user;
        req.userRole = getUserRole(bridged.user);
        req.authSource = "v1";
      }
    } catch {
      // optional
    }
  }

  if (token) {
    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      const user = await User.findById(decoded.id).select("-password").lean();

      // Same account rule as isAuth: only archived or deactivated accounts are refused.
      if (
        user &&
        user.is_archived !== 1 &&
        user.is_active !== 0 &&
        user.is_active !== false &&
        tokenRoleMatches(decoded, user)
      ) {
        // --- NEW: Verify device is active ---
        const device = await UserDevice.findOne({
          access_token: token,
          user_id: user._id,
          is_active: true,
        }).lean();

        if (device) {
          req.user = user;
          req.authUser = user;
          req.userRole = getUserRole(user);
          req.device = device;
          req.accessToken = token;

          touchDevice(device);
        }
      }
    } catch (error) {
      // Don't fail the request if auth is optional
    }
  }

  next();
};

// Role-based authorization middleware
export const authorize = (...roles) => {
  // Unknown names are dropped, never turned into "student".
  const allowed = roles.filter(isValidRole).map(normalizeRole);
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Not authorized, user not found",
      });
    }

    // users.role (lib/roles.js); user_type is b2b/b2c, never a role.
    const userRole = getUserRole(req.user);
    if (!allowed.includes(userRole)) {
      return res.status(403).json({
        success: false,
        message: `User role ${userRole} is not authorized to access this route`,
      });
    }
    next();
  };
};

// Middleware to enforce single device session (kept as is)
export const enforceSingleDevice = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const currentDeviceId = req.device?._id;

    // Count active devices for this user
    const activeDevices = await UserDevice.countDocuments({
      user_id: userId,
    });

    const DEVICE_LIMIT = parseInt(process.env.DEVICE_LIMIT) || 1;

    // If more than device limit, remove oldest ones (matching original)
    if (activeDevices > DEVICE_LIMIT) {
      const devicesToRemove = await UserDevice.find({
        user_id: userId,
        _id: { $ne: currentDeviceId },
      }).sort({ last_active: 1 });

      const devicesToDeleteCount = devicesToRemove.length - (DEVICE_LIMIT - 1);

      for (
        let i = 0;
        i < devicesToDeleteCount && i < devicesToRemove.length;
        i++
      ) {
        await UserDevice.deleteOne({ _id: devicesToRemove[i]._id });
      }

      // Send response only if this is the request that caused the limit breach
      // Otherwise, just continue
      if (devicesToDeleteCount > 0) {
        return res.status(409).json({
          success: false,
          message: `You have been logged out from other devices due to ${DEVICE_LIMIT} device limit`,
          singleDeviceEnforced: true,
          devicesRemoved: devicesToDeleteCount,
        });
      }
    }

    next();
  } catch (error) {
    console.error("Single device enforcement error:", error);
    next();
  }
};

// Middleware to check profile access (matching original logic)
export const checkProfileAccess = async (req, res, next) => {
  try {
    const profileId =
      req.params.profileId ||
      req.body.profile_id ||
      req.query.profile_id ||
      req.headers.profile_id;

    if (!profileId) {
      // If no profile ID, try to get default profile
      const defaultProfile = await Profile.findOne({
        user_id: req.user._id,
        is_default_profile: 1,
        is_archived: false,
        is_active: true,
      }).lean();

      if (defaultProfile) {
        req.profile = defaultProfile;
        req.body.profile_id = defaultProfile._id;
      }
      return next();
    }

    const profile = await Profile.findOne({
      _id: profileId,
      user_id: req.user._id,
      is_archived: false,
      is_active: true,
    }).lean();

    if (!profile) {
      return res.status(403).json({
        success: false,
        message: "Access denied to this profile",
      });
    }

    req.profile = profile;
    req.body.profile_id = profile._id;
    next();
  } catch (error) {
    console.error("Profile access error:", error);
    return res.status(500).json({
      success: false,
      message: "Error checking profile access",
    });
  }
};

// Middleware to check PIN verification status (matching original)
export const checkPinVerification = async (req, res, next) => {
  try {
    const profileId = req.profile?._id || req.body.profile_id;

    if (!profileId) {
      return next();
    }

    const profile = await Profile.findOne({
      _id: profileId,
      user_id: req.user._id,
      is_archived: false,
    }).lean();

    if (!profile) {
      return next();
    }

    // If PIN lock is not enabled, skip verification
    if (!profile.is_pin_lock_enable) {
      return next();
    }

    // Check if PIN is already verified for this device
    const verifiedDevice = await UserDevice.findOne({
      access_token: req.accessToken,
      profile_id: profileId,
    }).lean();

    if (!verifiedDevice && profile.is_pin_lock_enable) {
      return res.status(403).json({
        success: false,
        message: "PIN verification required",
        requiresPinVerification: true,
        profileId: profileId,
      });
    }

    next();
  } catch (error) {
    console.error("PIN verification check error:", error);
    next();
  }
};

// Company/admin access check (matching original - isCheif check)
export const checkAdminAccess = async (req, res, next) => {
  try {
    const userEmail = req.user.email;
    const isAdmin = req.user.user_type === "admin" || req.user.role === "admin";

    if (!isAdmin) {
      return res.status(403).json({
        success: false,
        message: "Admin access required",
      });
    }

    req.isAdmin = true;
    next();
  } catch (error) {
    console.error("Admin access check error:", error);
    return res.status(500).json({
      success: false,
      message: "Error checking admin access",
    });
  }
};

// Client access check (matching original isClient logic)
export const checkClientAccess = async (req, res, next) => {
  try {
    req.isClient = req.user.user_type === "client";
    next();
  } catch (error) {
    console.error("Client access check error:", error);
    req.isClient = false;
    next();
  }
};

// Optional: Combined middleware for full auth with all checks
export const fullAuth = [
  protect,
  checkProfileAccess,
  checkPinVerification,
  enforceSingleDevice,
];
