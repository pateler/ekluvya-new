// Added teacher dashboard routes. Mounted by teacherRoutes.js after protect + requireRole("teacher").
// Every body, query and id is validated; scope checks live in the controller.
import express from "express";
import multer from "multer";
import { z } from "zod";
import { requireStudentAccess } from "../middleware/rbac.js";
import { aiFeatureLimiter, writeLimiter } from "../middleware/rateLimiters.js";
import { validateLegacy } from "../middleware/v1Validate.js";
import { sendRsp } from "../lib/response.js";
import { NOTE_MAX_BYTES } from "../services/notesDownloadService.js";
import * as c from "../controllers/teacherPortalController.js";
import { allowResponse, auditOnSuccess, byMethod } from "../middleware/allowResponse.js";
import { portalRead, portalWrite } from "../middleware/portalLimits.js";
import { allowTeacherDashboard as allow } from "../lib/portalTemplates.js";

const router = express.Router();
const objectId = z.string().regex(/^[a-f0-9]{24}$/i, "Invalid id");
const params = validateLegacy({ params: z.object({ id: objectId }) });

// Per-user limits (reads 120/min, writes 30/min) on every dashboard route, on top of the older per-route limiters;
// deny-by-default allow-lists on every reply (lib/portalTemplates.js, shapes = frontend/src/api/teacher.ts);
// AccessAudit rows on student-detail and AI-summary reads.
router.use(byMethod(portalRead, portalWrite));
const classQuery = validateLegacy({ query: z.object({ class: z.string().min(1).max(300).optional(), lang: z.enum(["en", "hi"]).optional() }) });
const studentParam = validateLegacy({ params: z.object({ studentId: objectId }) });
const studentAudit = (action) => auditOnSuccess("student", action, (req) => req.params.studentId);
router.get("/overview", classQuery, allowResponse(allow, "overview"), c.overview);
router.get("/class-summary", aiFeatureLimiter, classQuery, auditOnSuccess("class", "teacher_read_class_ai", (req) => req.query.class ?? "default"), allowResponse(allow, "classSummary"), c.classSummary);
router.get("/students/:studentId/overview", studentParam, requireStudentAccess("teacher"), studentAudit("teacher_view_student"), allowResponse(allow, "student"), c.studentOverview);
router.get("/students/:studentId/ai-summary", aiFeatureLimiter, studentParam, classQuery, requireStudentAccess("teacher"), studentAudit("teacher_read_student_ai"), allowResponse(allow, "studentSummary"), c.studentSummary);
router.get("/content", allowResponse(allow, "content"), c.content);

const doubt = allowResponse(allow, "doubt");
router.get("/doubts", allowResponse(allow, "doubts"), c.doubts);
router.post("/doubts/:id/answers", writeLimiter, params, validateLegacy({ body: z.object({ body: z.string().trim().min(5).max(2000) }) }), doubt, c.doubtAnswer);
router.put("/doubts/:id/verify", writeLimiter, params, validateLegacy({ body: z.object({ answer_id: objectId }) }), doubt, c.doubtVerify);
router.post("/doubts/:id/flag", writeLimiter, params, validateLegacy({ body: z.object({ reason: z.string().trim().min(3).max(300) }) }), doubt, c.doubtFlag);

const check = z
  .object({
    video_id: objectId,
    trigger_type: z.enum(["timestamp", "end_of_video"]),
    trigger_sec: z.coerce.number().int().min(0).max(24 * 3600),
    prompt: z.string().trim().min(3).max(1000),
    options: z.array(z.string().trim().min(1).max(300)).min(2).max(5),
    correct_answer: z.string().trim().min(1).max(300),
    explanation: z.string().trim().min(1).max(2000),
    topic_tags: z.array(z.string().trim().min(1).max(80)).max(10).optional(),
  })
  .refine((b) => b.options.includes(b.correct_answer), { message: "The correct answer must be one of the options", path: ["correct_answer"] })
  .refine((b) => new Set(b.options.map((o) => o.toLowerCase())).size === b.options.length, { message: "Options must be different", path: ["options"] });
const write = allowResponse(allow, "write");
router.get("/quick-checks", allowResponse(allow, "checks"), c.checks);
router.post("/quick-checks", writeLimiter, validateLegacy({ body: check }), write, c.checkCreate);
router.put("/quick-checks/:id", writeLimiter, params, validateLegacy({ body: check }), write, c.checkUpdate);
router.delete("/quick-checks/:id", writeLimiter, params, write, c.checkRemove);

// LIVE_JOIN_HOSTS (comma list) restricts meeting hosts when set (same rule as /api/teacher/v2/live-sessions).
export const joinHostAllowed = (u) => {
  const list = String(process.env.LIVE_JOIN_HOSTS || "").split(",").map((h) => h.trim().toLowerCase()).filter(Boolean);
  const host = new URL(u).hostname.toLowerCase();
  return !list.length || list.some((h) => host === h || host.endsWith(`.${h}`));
};
const live = z.object({
  title: z.string().trim().min(3).max(150),
  class_key: z.string().min(1).max(200),
  subject: z.string().trim().max(100).optional(),
  chapter: z.string().trim().max(150).optional(),
  description: z.string().trim().max(1000).optional(),
  scheduled_at: z.string().datetime({ offset: true }).refine((d) => Date.parse(d) > Date.now(), "Choose a time in the future"),
  duration_min: z.coerce.number().int().min(10).max(240),
  join_url: z.string().url().refine((u) => u.startsWith("https://"), "The join link must start with https://").refine(joinHostAllowed, "This meeting host is not allowed"),
});
router.get("/live", allowResponse(allow, "live"), c.liveList);
router.post("/live", writeLimiter, validateLegacy({ body: live }), write, c.liveCreate);
router.put("/live/:id", writeLimiter, params, validateLegacy({ body: live }), write, c.liveUpdate);
router.post("/live/:id/cancel", writeLimiter, params, write, c.liveCancel);

const pdf = (req, res, next) =>
  multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: NOTE_MAX_BYTES(), files: 1, fields: 4, fieldSize: 1024 },
    fileFilter: (_req, file, cb) =>
      file.mimetype === "application/pdf" ? cb(null, true) : cb(Object.assign(new Error("Only PDF files are accepted"), { statusCode: 415 })),
  }).single("file")(req, res, (error) => {
    if (!error) return next();
    if (error.code === "LIMIT_FILE_SIZE") return sendRsp(res, 413, "The PDF is too large");
    return sendRsp(res, error.statusCode || 400, error.statusCode ? error.message : "Could not read the upload");
  });
router.get("/notes", allowResponse(allow, "notes"), c.notes);
router.get("/notes/:id/download", writeLimiter, params, allowResponse(allow, "link"), c.noteDownload);
router.put("/notes/:id/file", writeLimiter, params, pdf, write, c.noteReplace);
router.delete("/notes/:id", writeLimiter, params, write, c.noteRemove);

router.get("/feedback", allowResponse(allow, "feedback"), c.feedback);

export default router;
