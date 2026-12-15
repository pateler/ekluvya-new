import express from "express";
import { protect } from "../middleware/authMiddleware.js";
import { studentOnly } from "../middleware/rbac.js";
import { upload } from "../middleware/uploadMiddleware.js";
import * as profileController from "../controllers/profileController.js";
import { pinLimiter } from "../middleware/rateLimiters.js";
import mongoose from "mongoose";
import Profile from "../models/Profile.js";

const router = express.Router();

// All profile routes require authentication
router.use(protect);
// Student accounts only when ENFORCE_STUDENT_ONLY_ROUTES=true (middleware/rbac.js).
router.use(studentOnly);

router.get("/active", profileController.getActiveProfile);
router.post("/active/:profileId", profileController.setActiveProfile);

router.get("/fetch/:profileId", profileController.fetchProfileById);

// Profile CRUD operations
router.post(
  "/create",
  upload.single("profile_picture"),
  profileController.createProfile,
);
router.get("/list", profileController.listProfiles);

// Update and delete (with params)
router.put(
  "/update/:profileId",
  upload.single("profile_picture"),
  profileController.updateProfile,
);
router.delete("/:profileId", profileController.deleteProfile);

// Generic profile route (must come LAST)
router.get("/profile/:profileId", protect, async (req, res) => {
  try {
    // Only the signed-in user's own profiles (user_id is stored as an ObjectId or as its string).
    const id = String(req.user._id);
    if (!mongoose.isValidObjectId(req.params.profileId)) {
      return res.status(404).json({ success: false, message: "Profile not found" });
    }
    const profile = await Profile.findOne({
      _id: req.params.profileId,
      user_id: { $in: [id, new mongoose.Types.ObjectId(id)] },
      is_archived: 0,
    }).select("-PIN -pin_hash");
    if (!profile) {
      return res
        .status(404)
        .json({ success: false, message: "Profile not found" });
    }
    res.json({ success: true, data: profile });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// PIN management
router.post("/pin-verification/:profileId", pinLimiter, profileController.verifyPin);
router.post("/set-pin/:profileId", profileController.setPin);
router.post("/disable-pin/:profileId", profileController.disablePin);

// Avatar images
router.get("/default-avatars", profileController.getDefaultAvatars);

// Email OTP for profile actions
router.get("/send-email-otp/:profileId", pinLimiter, profileController.sendEmailOtp);
router.post("/verify-email-otp/:profileId", pinLimiter, profileController.verifyEmailOtp);

export default router;
