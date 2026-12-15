// routes/ratingRoutes.js
import express from "express";
import rateLimit from "express-rate-limit";
import ratingController, { compareTeachers } from "../controllers/ratingController.js";
import { anyAuth } from "../middleware/anyAuth.js";
import { protect } from "../middleware/authMiddleware.js";
import { studentOnly } from "../middleware/rbac.js";

const router = express.Router();

// Runs after protect, so every request has a user. Keyed by user rather than IP
// so a school's shared network doesn't lock a whole class out.
const submitRatingLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: (req) => `rating:${req.user?._id || req.user?.id}`,
  message: {
    statusCode: 429,
    message: "Too many ratings. Please try again in a minute.",
    status: "error",
    error: true,
  },
});

// Save or replace the student's rating for a video.
router.post("/", protect, studentOnly, submitRatingLimiter, ratingController.submitRating);

// F10 addition, declared before /:media_id so it is not captured by it.
// Signed-in users of either site; aggregate only (no personal data).
router.get("/teachers/compare", anyAuth, compareTeachers);

// The student's own rating for a video: ?profile_id=<profile>
router.get("/:media_id", protect, studentOnly, ratingController.getMyRating);

export default router;
