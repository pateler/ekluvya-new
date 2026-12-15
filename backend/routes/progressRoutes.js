// new file (F1). Mounted at /api/progress.
//   PUT /video/:videoId      { position, duration } seconds
//   GET /chapter/:chapterId
//   GET /continue            ?page=&limit=
// studentOnlyStrict (ENFORCE_STUDENT_ONLY_NEW_ROUTES, default on) keeps teacher / parent /
// admin accounts out of learner data.
import express from "express";
import { z } from "zod";
import { learnerAuth } from "../middleware/anyAuth.js";
import { studentOnlyStrict } from "../middleware/rbac.js";
import { writeLimiter } from "../middleware/rateLimiters.js";
import { validateLegacy } from "../middleware/v1Validate.js";
import { idParams, pageQuery } from "../lib/featureSchemas.js";
import { chapterProgress, continueWatching, saveVideo } from "../controllers/progressController.js";

const router = express.Router();

router.use(learnerAuth, studentOnlyStrict);

router.put(
  "/video/:videoId",
  writeLimiter,
  validateLegacy({
    params: idParams("videoId"),
    body: z.object({
      position: z.coerce.number().min(0).max(24 * 3600),
      duration: z.coerce.number().min(0).max(24 * 3600).optional(),
    }),
  }),
  saveVideo,
);
router.get("/chapter/:chapterId", validateLegacy({ params: idParams("chapterId") }), chapterProgress);
router.get("/continue", validateLegacy({ query: pageQuery }), continueWatching);

export default router;
