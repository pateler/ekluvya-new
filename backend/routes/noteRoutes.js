// new file (F6). Mounted at /api/notes. All routes are scoped to the caller's profile.
//   GET    /?video_id=&chapter_id=&page=&limit=
//   POST   /        { video_id, timestamp_sec, content }
//   PUT    /:id     { content?, timestamp_sec? }
//   DELETE /:id
import express from "express";
import { z } from "zod";
import { learnerAuth } from "../middleware/anyAuth.js";
import { studentOnlyStrict } from "../middleware/rbac.js";
import { writeLimiter } from "../middleware/rateLimiters.js";
import { validateLegacy } from "../middleware/v1Validate.js";
import { idParams, objectId, pageQuery } from "../lib/featureSchemas.js";
import { create, list, remove, update } from "../controllers/noteController.js";

const router = express.Router();
const content = z.string().trim().min(1).max(2000);
const timestamp = z.coerce.number().min(0).max(24 * 3600);

router.use(learnerAuth, studentOnlyStrict);

router.get("/", validateLegacy({ query: pageQuery.and(z.object({ video_id: objectId.optional(), chapter_id: objectId.optional() })) }), list);
router.post("/", writeLimiter, validateLegacy({ body: z.object({ video_id: objectId, timestamp_sec: timestamp, content }) }), create);
router.put(
  "/:id",
  writeLimiter,
  validateLegacy({
    params: idParams("id"),
    body: z
      .object({ content: content.optional(), timestamp_sec: timestamp.optional() })
      .refine((b) => b.content !== undefined || b.timestamp_sec !== undefined, { message: "Nothing to update" }),
  }),
  update,
);
router.delete("/:id", writeLimiter, validateLegacy({ params: idParams("id") }), remove);

export default router;
