// new file (F8). Mounted at /api/doubts.
//   GET  /?chapter_id=&video_id=&page=&limit=   approved doubts (+ the caller's own pending ones)
//        staff (teacher/admin) may omit chapter/video: ?status=open|answered, admin also ?moderation_status=
//   POST /                  { chapter_id, video_id?, title, body }      learner
//   POST /:id/answers       { body }                                    any signed-in user
//   POST /:id/upvote        toggle                                      any signed-in user
//   PUT  /:id/verify        { answer_id }                               teacher / admin
//   PUT  /:id/moderate      { status: approved|flagged, reason? }       admin
import express from "express";
import { z } from "zod";
import { anyAuth, learnerAuth } from "../middleware/anyAuth.js";
import { requireRole, studentOnlyStrict } from "../middleware/rbac.js";
import { writeLimiter } from "../middleware/rateLimiters.js";
import { validateLegacy } from "../middleware/v1Validate.js";
import { idParams, objectId, pageQuery } from "../lib/featureSchemas.js";
import { answer, create, list, moderate, upvote, verify } from "../controllers/doubtController.js";

const router = express.Router();

router.get(
  "/",
  learnerAuth,
  validateLegacy({
    // chapter_id / video_id are required for learners; staff may list across chapters (controller checks).
    query: pageQuery.and(
      z.object({
        chapter_id: objectId.optional(),
        video_id: objectId.optional(),
        status: z.enum(["open", "answered"]).optional(),
        moderation_status: z.enum(["pending", "approved", "flagged"]).optional(),
      }),
    ),
  }),
  list,
);
router.post(
  "/",
  learnerAuth,
  studentOnlyStrict,
  writeLimiter,
  validateLegacy({
    body: z.object({
      chapter_id: objectId,
      video_id: objectId.optional(),
      title: z.string().trim().min(5).max(180),
      body: z.string().trim().min(10).max(2000),
    }),
  }),
  create,
);
router.post(
  "/:id/answers",
  anyAuth,
  writeLimiter,
  validateLegacy({ params: idParams("id"), body: z.object({ body: z.string().trim().min(5).max(2000) }) }),
  answer,
);
router.post("/:id/upvote", anyAuth, writeLimiter, validateLegacy({ params: idParams("id") }), upvote);
router.put(
  "/:id/verify",
  anyAuth,
  requireRole("teacher", "admin"),
  writeLimiter,
  validateLegacy({ params: idParams("id"), body: z.object({ answer_id: objectId }) }),
  verify,
);
router.put(
  "/:id/moderate",
  anyAuth,
  requireRole("admin"),
  writeLimiter,
  validateLegacy({
    params: idParams("id"),
    body: z.object({ status: z.enum(["approved", "flagged"]), reason: z.string().trim().max(300).optional() }),
  }),
  moderate,
);

export default router;
