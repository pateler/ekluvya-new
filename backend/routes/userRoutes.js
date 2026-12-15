import express from "express";
import { protect, authorize } from "../middleware/authMiddleware.js";
import User from "../models/User.js";
import { listUsers, setUserRole } from "../controllers/adminListController.js";
import { AccountError, changePassword, deleteAccount, exportAccount } from "../services/accountService.js";
import { authLimiter, writeLimiter } from "../middleware/rateLimiters.js";

const router = express.Router();

// account self-service and admin user list for the new site. Old Bearer or the
// new-site cookie (protect bridges both, P3). Answers { success, data } / { success:false, message }.
const accountError = (res, error, fallback) => {
  if (error instanceof AccountError) return res.status(error.statusCode).json({ success: false, message: error.message });
  console.error(`${fallback}:`, error.message);
  return res.status(500).json({ success: false, message: fallback });
};

// POST /api/user/change-password { current_password, new_password } (oldPassword/newPassword also read)
router.post("/change-password", protect, authLimiter, async (req, res) => {
  try {
    await changePassword(req.user._id, {
      current: req.body?.current_password ?? req.body?.oldPassword,
      next: req.body?.new_password ?? req.body?.newPassword,
    });
    return res.json({ success: true, data: { ok: true }, message: "Password changed. Other sessions were signed out." });
  } catch (error) {
    return accountError(res, error, "Failed to change password");
  }
});

// GET /api/user/export: everything stored about the caller, as a JSON download (DPDP right to access).
router.get("/export", protect, writeLimiter, async (req, res) => {
  try {
    const body = await exportAccount(req.user._id);
    res.setHeader("Content-Disposition", `attachment; filename="ekluvya-account-${req.user._id}.json"`);
    res.setHeader("Cache-Control", "no-store");
    return res.json(body);
  } catch (error) {
    return accountError(res, error, "Failed to export account data");
  }
});

// POST /api/user/delete-account { reason? } (DPDP right to erasure; soft-delete, purged later)
router.post("/delete-account", protect, authLimiter, async (req, res) => {
  try {
    const result = await deleteAccount(req.user._id, { reason: req.body?.reason });
    return res.json({ success: true, data: result, message: "Your account has been deleted." });
  } catch (error) {
    return accountError(res, error, "Failed to delete account");
  }
});

// Admin: GET /api/user/all?page=&limit=&role=&q=, PUT /api/user/:id/role { role }
router.get("/all", protect, authorize("admin"), listUsers);
router.put("/:id/role", protect, authorize("admin"), writeLimiter, setUserRole);

// Get user profile
router.get("/profile", protect, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select("-password");
    res.json({ success: true, user });
  } catch (error) {
    res
      .status(500)
      .json({ success: false, message: "Failed to fetch profile" });
  }
});

// Update user profile
router.put("/profile", protect, async (req, res) => {
  try {
    const updates = req.body;
    const allowedUpdates = [
      "firstName",
      "lastName",
      "email",
      "dateOfBirth",
      "gender",
      "preparingFor",
    ];

    const filteredUpdates = {};
    allowedUpdates.forEach((field) => {
      if (updates[field]) filteredUpdates[field] = updates[field];
    });

    const user = await User.findByIdAndUpdate(req.user.id, filteredUpdates, {
      new: true,
      runValidators: true,
    }).select("-password");

    res.json({ success: true, user });
  } catch (error) {
    res
      .status(500)
      .json({ success: false, message: "Failed to update profile" });
  }
});

export default router;
