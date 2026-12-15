// Teacher dashboard API, mounted at /api/teacher.
// Every route needs a signed-in teacher; student routes also need an active
// teacher link to that student (otherwise 404, see middleware/rbac.js).
import express from "express";
import { protect } from "../middleware/authMiddleware.js";
import { requireRole, requireStudentAccess } from "../middleware/rbac.js";
import {
  getDashboard,
  getMyClasses,
  getMyStudents,
  getProgressHeatmap,
  getStudentProgress,
} from "../controllers/teacherController.js";
import teacherPortalRoutes from "./teacherPortalRoutes.js";

const router = express.Router();

router.use(protect, requireRole("teacher"));

// Paths as in docs/role-based-access-plan.md §2.9 (plus /classes for the filters).
router.get("/summary", getDashboard);
router.get("/classes", getMyClasses);
router.get("/students", getMyStudents);
// students × chapters progress grid for the new teacher dashboard.
router.get("/progress-heatmap", getProgressHeatmap);
router.get(
  "/students/:studentId",
  requireStudentAccess("teacher"),
  getStudentProgress,
);

// Class overview, student detail, doubts, quick checks, live sessions, notes and feedback.
router.use(teacherPortalRoutes);

export default router;
