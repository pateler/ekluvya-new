// School admin API, mounted at /api/school-admin. Paths as in
// docs/role-based-access-plan.md §2.9.
// Every route needs a signed-in school_admin (own school only) or admin.
import express from "express";
import { protect } from "../middleware/authMiddleware.js";
import { requireRole, requireStudentAccess } from "../middleware/rbac.js";
import {
  createAssignments,
  createTeacher,
  deleteAssignment,
  getStudentProgress,
  listAssignments,
  listStudents,
  listTeachers,
  resetTeacherPassword,
  updateTeacher,
  getAnalytics,
} from "../controllers/schoolAdminController.js";

const router = express.Router();

router.use(protect, requireRole("school_admin", "admin"));

router.get("/teachers", listTeachers);
router.post("/teachers", createTeacher);
router.patch("/teachers/:id", updateTeacher);
router.post("/teachers/:id/reset-password", resetTeacherPassword);

router.get("/students", listStudents);
// F14 addition. School analytics (JSON or ?format=csv).
router.get("/analytics", getAnalytics);
// For school_admin / admin the check is by school (admin: any); the link type
// argument only matters for teachers and parents.
router.get("/students/:studentId", requireStudentAccess("teacher"), getStudentProgress);

router.get("/assignments", listAssignments);
router.post("/assignments", createAssignments);
router.delete("/assignments/:linkId", deleteAssignment);

export default router;
