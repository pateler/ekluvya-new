import express from "express";
const router = express.Router();
import reportController from "../controllers/reportController.js";
import { optionalAuth } from "../middleware/authMiddleware.js";
import { requireAssessmentAccess } from "../middleware/assessmentAccess.js";

// both routes were unauthenticated. Same rule as GET /api/assessment/:id: owner or
// admin for registered users' reports, guest reports by id (REPORT_GUEST_ACCESS).
router.get("/:id/stream", optionalAuth, requireAssessmentAccess, reportController.stream);
router.get("/:id", optionalAuth, requireAssessmentAccess, reportController.get);

export default router;
