// Parent dashboard API, mounted at /api/parent. Paths as in
// docs/role-based-access-plan.md §2.9.
// Every route needs a signed-in parent; child routes also need an active parent
// link to that child (otherwise 404, see middleware/rbac.js).
import express from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { writeLimiter } from "../middleware/rateLimiters.js";
import { allowResponse, auditOnSuccess } from "../middleware/allowResponse.js";
import { portalRead, portalWrite } from "../middleware/portalLimits.js";
import { allowParentDashboard as allow } from "../lib/portalTemplates.js";
import { validateLegacy } from "../middleware/v1Validate.js";
import { protect } from "../middleware/authMiddleware.js";
import { requireRole, requireStudentAccess } from "../middleware/rbac.js";
import {
  getChildProgress,
  getChildren,
  linkChild,
  listLinks,
  unlinkChild,
  getWeeklyDigest,
  getDashboard,
  getSummary,
  getPreferences,
  updatePreferences,
  setConsent,
} from "../controllers/parentController.js";

const router = express.Router();

// Link codes are 8 characters from 31; these limits keep guessing impractical.
// shortcut: in-memory counters are per process and reset on restart; switch to a
// shared store if the API runs on more than one instance.
const tooMany = { success: false, message: "Too many attempts. Please try again later." };
// Per parent account (runs after protect), so a shared network doesn't block others.
const linkCodePerParent = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: (req) => `parent-link:${req.user?._id}`,
  message: tooMany,
});
// Per IP, against one person trying codes from many parent accounts.
const linkCodePerIp = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 50,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: tooMany,
});

router.use(protect, requireRole("parent"));

router.post("/links", linkCodePerIp, linkCodePerParent, linkChild);
router.get("/links", listLinks);
router.get("/children", getChildren);
router.get("/children/:studentId", requireStudentAccess("parent"), getChildProgress);
router.delete("/children/:studentId", requireStudentAccess("parent"), unlinkChild);
// F14 addition. Weekly digest for a linked child.
router.get("/digest/:studentId", requireStudentAccess("parent"), getWeeklyDigest);

// Dashboard additions. Child routes keep the same link check.
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM (24h, IST)");
// (+ per-user limits, deny-by-default allow-lists with the frontend's shapes, AccessAudit on child views/summary reads)
const childParam = validateLegacy({ params: z.object({ studentId: z.string().regex(/^[a-f0-9]{24}$/i, "Invalid id") }) });
const childAudit = (action) => auditOnSuccess("student", action, (req) => req.params.studentId);
router.get("/children/:studentId/dashboard", portalRead, childParam, requireStudentAccess("parent"), childAudit("parent_view_child"), allowResponse(allow, "dashboard"), getDashboard);
router.get("/children/:studentId/ai-summary", portalRead, childParam, validateLegacy({ query: z.object({ lang: z.enum(["en", "hi"]).optional() }) }), requireStudentAccess("parent"), childAudit("parent_read_ai_summary"), allowResponse(allow, "summary"), getSummary);
router.put("/children/:studentId/consent", portalWrite, writeLimiter, childParam, requireStudentAccess("parent"), validateLegacy({ body: z.object({ granted: z.boolean() }) }), allowResponse(allow, "preferences"), setConsent);
router.get("/preferences", portalRead, allowResponse(allow, "preferences"), getPreferences);
router.put(
  "/preferences",
  portalWrite,
  writeLimiter,
  allowResponse(allow, "preferences"),
  validateLegacy({
    body: z.object({
      digest_enabled: z.boolean().optional(),
      digest_channel: z.enum(["email", "whatsapp", "in_app"]).optional(),
      language: z.enum(["en", "hi"]).optional(),
      quiet_hours: z.object({ start: hhmm.optional(), end: hhmm.optional() }).optional(),
    }),
  }),
  updatePreferences,
);

export default router;
