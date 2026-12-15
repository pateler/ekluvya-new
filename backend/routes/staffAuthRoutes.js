// new file (audit phase 4). Teacher/parent username + password routes, mounted at /api/auth next to the old
// auth routes (no path overlaps) and the admin provisioning routes at /api/admin/staff-accounts.
import express from "express";
import rateLimit from "express-rate-limit";
import { protect } from "../middleware/authMiddleware.js";
import { anyAuth } from "../middleware/anyAuth.js";
import { requireRole } from "../middleware/rbac.js";
import { portalWrite } from "../middleware/portalLimits.js";
import { staffChangePassword, staffForgot, staffLogin, INVALID } from "../controllers/staffAuthController.js";
import { createStaffAccount, listStaffAccounts, resetStaffPassword, setStaffDisabled } from "../controllers/staffAccountController.js";

// 10 sign-in attempts per minute per IP (the per username+IP lockout is in lib/staffLockout.js). The limit
// answer keeps the generic message so it says nothing about the account.
const perIp = (limit, windowMs, message) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (req, res, _next, options) => {
      const seconds = Math.ceil(options.windowMs / 1000);
      res.set("Retry-After", String(seconds));
      res.status(429).json({ success: false, message, retryAfter: seconds });
    },
  });
const loginPerIp = perIp(10, 60 * 1000, INVALID);
const forgotPerIp = perIp(10, 60 * 60 * 1000, "Too many attempts. Please try again later.");

export const staffAuthRouter = express.Router();
staffAuthRouter.post("/staff-login", loginPerIp, staffLogin);
staffAuthRouter.post("/staff-forgot", forgotPerIp, staffForgot);
staffAuthRouter.post("/staff-change-password", protect, requireRole("teacher", "parent"), portalWrite, staffChangePassword);

export const staffAccountRouter = express.Router();
staffAccountRouter.use(anyAuth, requireRole("admin"));
staffAccountRouter.get("/", listStaffAccounts);
staffAccountRouter.post("/", portalWrite, createStaffAccount);
staffAccountRouter.post("/:id/reset-password", portalWrite, resetStaffPassword);
staffAccountRouter.put("/:id/disable", portalWrite, setStaffDisabled);
