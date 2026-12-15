import express from "express";
const router = express.Router();
import { optionalAuth } from "../middleware/authMiddleware.js";
import { studentOnly } from "../middleware/rbac.js";
import { requireAssessmentAccess } from "../middleware/assessmentAccess.js";
import { writeLimiter } from "../middleware/rateLimiters.js";
import assessmentController from "../controllers/assessmentController.js";

// writeLimiter added to the write routes (per user, or per IP for guests).
router.post("/save", optionalAuth, writeLimiter, studentOnly, assessmentController.save);
router.post("/in-progress", optionalAuth, assessmentController.getInProgress);
// was unauthenticated. Owner (or admin) only for registered users' assessments;
// guest assessments stay readable by id (REPORT_GUEST_ACCESS). See middleware/assessmentAccess.js.
router.get("/:id", optionalAuth, requireAssessmentAccess, assessmentController.getById);
router.post('/sync-student', optionalAuth, writeLimiter, assessmentController.syncStudentToOnesaz);

export default router;
