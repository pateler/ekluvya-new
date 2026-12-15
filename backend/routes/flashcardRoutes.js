// new file (F5). Mounted at /api/flashcards.
//   GET  /today                      learner: due cards (deck filled from approved templates)
//   POST /:id/review                 learner: { grade: 0-5 } (SM-2)
//   POST /generate/:chapterId        admin: { count? } AI templates, land as pending_review
//   GET  /templates                  admin: ?status=pending_review|approved|rejected&chapter_slug=
//   PUT  /templates/:id/review       admin: { status: approved|rejected }
import express from "express";
import { z } from "zod";
import { anyAuth, learnerAuth } from "../middleware/anyAuth.js";
import { requireRole, studentOnlyStrict } from "../middleware/rbac.js";
import { aiFeatureLimiter, writeLimiter } from "../middleware/rateLimiters.js";
import { validateLegacy } from "../middleware/v1Validate.js";
import { idParams, pageQuery } from "../lib/featureSchemas.js";
import { generate, review, reviewTemplateStatus, templates, today } from "../controllers/flashcardController.js";

const router = express.Router();
const admin = [anyAuth, requireRole("admin")];

router.get("/today", learnerAuth, studentOnlyStrict, validateLegacy({ query: pageQuery }), today);
router.post(
  "/:id/review",
  learnerAuth,
  studentOnlyStrict,
  writeLimiter,
  validateLegacy({ params: idParams("id"), body: z.object({ grade: z.coerce.number().int().min(0).max(5) }) }),
  review,
);
router.post(
  "/generate/:chapterId",
  ...admin,
  aiFeatureLimiter,
  validateLegacy({ params: idParams("chapterId"), body: z.object({ count: z.coerce.number().int().min(1).max(20).default(8) }) }),
  generate,
);
router.get(
  "/templates",
  ...admin,
  validateLegacy({
    query: pageQuery.and(
      z.object({
        status: z.enum(["pending_review", "approved", "rejected"]).default("pending_review"),
        chapter_slug: z.string().max(150).optional(),
      }),
    ),
  }),
  templates,
);
router.put(
  "/templates/:id/review",
  ...admin,
  writeLimiter,
  validateLegacy({ params: idParams("id"), body: z.object({ status: z.enum(["approved", "rejected"]) }) }),
  reviewTemplateStatus,
);

export default router;
