// new file (F12). Mounted at /api/ai/tutor.
//   POST /           { question, chapter_id?, video_id?, language?: en|hi|hinglish, conversation_id? }
//   GET  /history    ?page=&limit=
// Free accounts get AI_DAILY_LIMIT_FREE answers a day, subscribers their plan's limit (429 after).
import express from "express";
import { z } from "zod";
import { learnerAuth } from "../middleware/anyAuth.js";
import { studentOnlyStrict } from "../middleware/rbac.js";
import { aiFeatureLimiter } from "../middleware/rateLimiters.js";
import { validateLegacy } from "../middleware/v1Validate.js";
import { objectId, pageQuery } from "../lib/featureSchemas.js";
import { ask, history } from "../controllers/aiTutorController.js";

const router = express.Router();

router.use(learnerAuth, studentOnlyStrict);

router.post(
  "/",
  aiFeatureLimiter,
  validateLegacy({
    body: z.object({
      question: z.string().trim().min(2).max(1000),
      chapter_id: objectId.optional(),
      video_id: objectId.optional(),
      language: z.enum(["en", "hi", "hinglish"]).default("en"),
      conversation_id: objectId.optional(),
    }),
  }),
  ask,
);
router.get("/history", validateLegacy({ query: pageQuery }), history);

export default router;
