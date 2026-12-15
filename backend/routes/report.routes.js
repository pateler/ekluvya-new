import express from "express";
import { courseUsageReport } from "../controllers/courseUsageReport.controller.js";
import { protect, authorize } from "../middleware/authMiddleware.js";
import { requireRole, requireSchoolReportAccess } from "../middleware/rbac.js";
import {
  allUsersOttUsageReport,
  allUsersOttUsageReportExport,
  schoolOttUsageReport,
} from "../controllers/report.controller.js";

const router = express.Router();

// Course reports list every viewer's email and phone: admin accounts only.
const adminOnly = [protect, requireRole("admin")];

router.get("/course-ott-usage", ...adminOnly, courseUsageReport());
router.get("/course-ott-usage/summary/export", ...adminOnly, courseUsageReport("summary"));
router.get("/course-ott-usage/users/export", ...adminOnly, courseUsageReport("users"));

// All-users reports expose every user's email and phone: platform admins only.
const platformAdminOnly = [protect, authorize("admin", "super_admin")];

// School admins see only their own school (school_code is pinned by
// requireSchoolReportAccess); admins may pick any school.
router.get("/school-ott-usage", protect, requireSchoolReportAccess, schoolOttUsageReport);
router.get("/users-ott-usage", ...platformAdminOnly, allUsersOttUsageReport);
router.get("/users-ott-usage/", ...platformAdminOnly, allUsersOttUsageReport);
router.get("/users-ott-usage/export", ...platformAdminOnly, allUsersOttUsageReportExport);
router.get("/users-ott-usage/export/", ...platformAdminOnly, allUsersOttUsageReportExport);

export default router;
