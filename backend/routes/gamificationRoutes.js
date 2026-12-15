// new file (F2). Mounted at /api/gamification.
//   GET /me       streak, XP, today's goal progress, earned badges
//   PUT /goal     { daily_goal_minutes: 5..240 }
//   GET /badges   badge catalogue with earned flags and progress
import express from "express";
import { z } from "zod";
import { learnerAuth } from "../middleware/anyAuth.js";
import { studentOnlyStrict } from "../middleware/rbac.js";
import { writeLimiter } from "../middleware/rateLimiters.js";
import { validateLegacy } from "../middleware/v1Validate.js";
import { badges, me, updateGoal } from "../controllers/gamificationController.js";

const router = express.Router();

router.use(learnerAuth, studentOnlyStrict);

router.get("/me", me);
router.put(
  "/goal",
  writeLimiter,
  validateLegacy({ body: z.object({ daily_goal_minutes: z.coerce.number().int().min(5).max(240) }) }),
  updateGoal,
);
router.get("/badges", badges);

export default router;
