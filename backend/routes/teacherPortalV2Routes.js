// Teacher API v2, mounted at /api/teacher/v2 (old /api/teacher routes and shapes are untouched).
// Auth: anyAuth (old Bearer or new cookie) -> role teacher -> class/student assignment (TEACHER_ASSIGNMENT_MODE).
// Limits: reads 120/min, writes 30/min, AI summary regeneration 6/hour, CSV 10/hour. Lists are paginated (limit <= 100).
import express from "express";
import multer from "multer";
import { z } from "zod";
import { anyAuth } from "../middleware/anyAuth.js";
import { requireTeacher, requireTeacherOfClass, requireTeacherOfStudent } from "../middleware/requireTeacherOfClass.js";
import { portalAi, portalCsv, portalRead, portalWrite } from "../middleware/portalLimits.js";
import { validateLegacy } from "../middleware/v1Validate.js";
import { ROLE, getUserRole } from "../lib/roles.js";
import * as c from "../controllers/teacherPortalV2Controller.js";

const router = express.Router();
const oid = z.string().regex(/^[a-f0-9]{24}$/i, "Invalid id");
const classKeyParam = z.string().min(1).max(300);
const lang = z.enum(["en", "hi"]).default("en");
const paging = { page: z.coerce.number().int().min(1).max(1000).default(1), limit: z.coerce.number().int().min(1).max(100).default(20) };
const params = (shape) => validateLegacy({ params: z.object(shape) });
const query = (shape) => validateLegacy({ query: z.object(shape) });
const body = (schema) => validateLegacy({ body: schema });

router.use(anyAuth);
const teacher = [requireTeacher];
const ofClass = [params({ classId: classKeyParam }), requireTeacher, requireTeacherOfClass];
const ofStudent = [params({ studentId: oid }), requireTeacher, requireTeacherOfStudent];

router.get("/me/assignments", portalRead, ...teacher, c.myAssignments);
router.get("/config/status-rules", portalRead, ...teacher, c.statusRules);
router.get("/classes", portalRead, ...teacher, c.classes);

const listQuery = {
  search: z.string().trim().max(60).optional(), status: z.enum(["excelling", "on_track", "attention"]).optional(), subject: z.string().trim().max(100).optional(),
  sort: z.enum(["name", "average", "syllabus", "streak", "last_active", "week_minutes", "status"]).default("name"), order: z.enum(["asc", "desc"]).default("asc"),
};
router.get("/classes/:classId/overview", portalRead, ...ofClass, c.classOverview);
router.get("/classes/:classId/students/export.csv", portalCsv, ...ofClass, query(listQuery), c.exportCsv);
router.get("/classes/:classId/students", portalRead, ...ofClass, query({ ...listQuery, ...paging }), c.students);
router.get("/classes/:classId/ai-summary", portalRead, ...ofClass, query({ lang }), c.classAiSummary);
router.post("/classes/:classId/ai-summary/regenerate", portalAi, ...ofClass, body(z.object({ lang })), c.classAiRegenerate);

router.get("/students/:studentId", portalRead, ...ofStudent, c.studentDetail);
router.get("/students/:studentId/results", portalRead, ...ofStudent, query(paging), c.studentResults);
router.get("/students/:studentId/ai-summary", portalRead, ...ofStudent, query({ lang }), c.studentAiSummary);
router.post("/students/:studentId/ai-summary/regenerate", portalAi, ...ofStudent, body(z.object({ lang })), c.studentAiRegenerate);

// doubts (F8)
const id = params({ id: oid });
router.get("/doubts", portalRead, ...teacher, query({ class: classKeyParam.optional(), status: z.enum(["unanswered", "answered", "flagged"]).optional(), chapter: oid.optional(), ...paging }), c.doubts);
router.get("/doubts/:id", portalRead, id, ...teacher, c.doubt);
router.post("/doubts/:id/answers", portalWrite, id, ...teacher, body(z.object({ body: z.string().trim().min(5).max(2000) })), c.answer);
router.post("/doubts/:id/verify", portalWrite, id, ...teacher, body(z.object({ answer_id: oid })), c.verify);
router.post("/doubts/:id/flag", portalWrite, id, ...teacher, body(z.object({ reason: z.string().trim().min(3).max(300) })), c.flag);

// quick checks (F4): contentRef points at OLD content ids (episode or chapter)
const check = z
  .object({
    contentRef: z.object({ type: z.enum(["episode", "chapter"]), id: oid }),
    atSec: z.union([z.literal("end"), z.coerce.number().int().min(0).max(24 * 3600)]),
    prompt: z.string().trim().min(3).max(1000),
    options: z.array(z.object({ text: z.string().trim().min(1).max(300), correct: z.boolean().default(false) })).min(2).max(5),
    explanation: z.string().trim().min(1).max(2000),
    topic_tags: z.array(z.string().trim().min(1).max(80)).max(10).optional(),
  })
  .refine((b) => b.options.filter((o) => o.correct).length === 1, { message: "Mark exactly one option as correct", path: ["options"] })
  .refine((b) => new Set(b.options.map((o) => o.text.toLowerCase())).size === b.options.length, { message: "Options must be different", path: ["options"] });
router.get("/quick-checks", portalRead, ...teacher, query(paging), c.checks);
router.post("/quick-checks", portalWrite, ...teacher, body(check), c.checkCreate);
router.put("/quick-checks/:id", portalWrite, id, ...teacher, body(check), c.checkUpdate);
router.delete("/quick-checks/:id", portalWrite, id, ...teacher, c.checkRemove);
router.get("/quick-checks/:id/stats", portalRead, id, ...teacher, c.checkStats);

// live sessions (F17): https only; LIVE_JOIN_HOSTS (comma list) restricts the hosts when set
const hostAllowed = (u) => {
  const list = String(process.env.LIVE_JOIN_HOSTS || "").split(",").map((h) => h.trim().toLowerCase()).filter(Boolean);
  const host = new URL(u).hostname.toLowerCase();
  return !list.length || list.some((h) => host === h || host.endsWith(`.${h}`));
};
const live = z.object({
  title: z.string().trim().min(3).max(150),
  class_key: z.string().min(1).max(300),
  subject: z.string().trim().max(100).optional(),
  chapter: z.string().trim().max(150).optional(),
  description: z.string().trim().max(1000).optional(),
  scheduled_at: z.string().datetime({ offset: true }).refine((d) => Date.parse(d) > Date.now(), "Choose a time in the future"),
  duration_min: z.coerce.number().int().min(10).max(240),
  join_url: z.string().url().refine((u) => u.startsWith("https://"), "The join link must start with https://").refine(hostAllowed, "This meeting host is not allowed"),
});
router.get("/live-sessions", portalRead, ...teacher, query(paging), c.liveList);
router.post("/live-sessions", portalWrite, ...teacher, body(live), c.liveCreate);
router.put("/live-sessions/:id", portalWrite, id, ...teacher, body(live), c.liveUpdate);
router.delete("/live-sessions/:id", portalWrite, id, ...teacher, c.liveRemove);
router.get("/live-sessions/:id/registrations", portalRead, id, ...teacher, query(paging), c.liveRegistrations);

// resources: teachers (assigned classes) or admins
const upload = (req, res, next) =>
  multer({ storage: multer.memoryStorage(), limits: { fileSize: c.MAX_BYTES, files: 1, fields: 6, fieldSize: 1024 } }).single("file")(req, res, (error) => {
    if (!error) return next();
    return res.status(error.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({ success: false, message: error.code === "LIMIT_FILE_SIZE" ? "The file is larger than 15 MB" : "Could not read the upload" });
  });
const teacherOrAdmin = (req, res, next) => ([ROLE.TEACHER, ROLE.ADMIN].includes(getUserRole(req.user)) ? next() : res.status(403).json({ success: false, message: "You do not have access to this area" }));
const resourceBody = z.object({ class_key: z.string().min(1).max(300), title: z.string().trim().min(2).max(150) });
router.post("/resources", portalWrite, teacherOrAdmin, upload, body(resourceBody), c.resourceCreate);
router.get("/resources", portalRead, ...teacher, query({ class: classKeyParam.optional(), ...paging }), c.resourceList);
router.put("/resources/:id", portalWrite, id, teacherOrAdmin, upload, body(z.object({ title: z.string().trim().min(2).max(150).optional() })), c.resourceReplace);
router.delete("/resources/:id", portalWrite, id, teacherOrAdmin, c.resourceRemove);
router.get("/resources/:id/preview", portalRead, id, ...teacher, c.resourcePreview);
router.get("/resources/:id/content", portalRead, id, ...teacher, c.resourceContent);

// feedback (F10)
router.get("/feedback/summary", portalRead, ...teacher, c.feedbackSummary);
router.get("/feedback/videos", portalRead, ...teacher, query(paging), c.feedbackVideos);
router.get("/feedback/reviews", portalRead, ...teacher, query(paging), c.feedbackReviews);

export default router;
