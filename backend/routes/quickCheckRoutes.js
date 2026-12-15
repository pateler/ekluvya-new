// new file (F4). Mounted at /api/quick-checks.
//   GET    /video/:videoId     learner: checks for a video (no answer key)
//   POST   /:id/attempt        learner: { selected_answer }
//   POST   /                   teacher/admin: create
//   PUT    /:id                teacher/admin: update
//   DELETE /:id                teacher/admin: archive (never hard-deleted)
import express from "express";
import { z } from "zod";
import { anyAuth, learnerAuth } from "../middleware/anyAuth.js";
import { requireRole, studentOnlyStrict } from "../middleware/rbac.js";
import { writeLimiter } from "../middleware/rateLimiters.js";
import { validateLegacy } from "../middleware/v1Validate.js";
import { idParams, objectId } from "../lib/featureSchemas.js";
import { attempt, create, listByVideo, remove, update } from "../controllers/quickCheckController.js";

const router = express.Router();
const author = [anyAuth, requireRole("teacher", "admin"), writeLimiter];

// refine() no longer wraps the object (innerType() is gone), and partial() now
// fills .default() values, so a PUT that omitted trigger_type would have reset it. The fields are kept
// without defaults here; create adds the defaults and update uses the plain partial.
const triggerType = z.enum(["timestamp", "end_of_video"]);
const triggerSec = z.coerce.number().min(0).max(24 * 3600);
const quickCheckFields = z.object({
    video_id: objectId,
    trigger_type: triggerType,
    trigger_sec: triggerSec,
    prompt: z.string().trim().min(3).max(1000),
    options: z.array(z.string().trim().min(1).max(300)).min(2).max(6),
    correct_answer: z.string().trim().min(1).max(300),
    explanation: z.string().trim().min(1).max(2000),
    chapter_slug: z.string().trim().max(150).optional(),
    topic_tags: z.array(z.string().trim().min(1).max(80)).max(10).optional(),
  });

const quickCheckBody = quickCheckFields
  .extend({ trigger_type: triggerType.default("end_of_video"), trigger_sec: triggerSec.default(0) })
  .refine((b) => b.options.includes(b.correct_answer), { message: "correct_answer must be one of options", path: ["correct_answer"] });

router.get("/video/:videoId", learnerAuth, studentOnlyStrict, validateLegacy({ params: idParams("videoId") }), listByVideo);
router.post(
  "/:id/attempt",
  learnerAuth,
  studentOnlyStrict,
  writeLimiter,
  validateLegacy({ params: idParams("id"), body: z.object({ selected_answer: z.string().trim().min(1).max(300) }) }),
  attempt,
);

router.post("/", ...author, validateLegacy({ body: quickCheckBody }), create);
router.put(
  "/:id",
  ...author,
  validateLegacy({ params: idParams("id"), body: quickCheckFields.omit({ video_id: true }).partial() }),
  update,
);
router.delete("/:id", ...author, validateLegacy({ params: idParams("id") }), remove);

export default router;
