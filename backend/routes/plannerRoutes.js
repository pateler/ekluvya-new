// new file (F13). Mounted at /api/planner.
//   GET   /                  the account's plan (or null)
//   POST  /generate          { exam_name, exam_date (YYYY-MM-DD), hours_per_day 0.5-10 }
//   PATCH /tasks/:index      { completed }   index 0-6 (Mon..Sun)
import express from "express";
import { z } from "zod";
import { learnerAuth } from "../middleware/anyAuth.js";
import { studentOnlyStrict } from "../middleware/rbac.js";
import { writeLimiter } from "../middleware/rateLimiters.js";
import { validateLegacy } from "../middleware/v1Validate.js";
import { current, generate, updateTask } from "../controllers/plannerController.js";

const router = express.Router();

router.use(learnerAuth, studentOnlyStrict);

router.get("/", current);
router.post(
  "/generate",
  writeLimiter,
  validateLegacy({
    body: z.object({
      exam_name: z.string().trim().min(2).max(60),
      exam_date: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
        .refine((d) => Date.parse(d) >= Date.now() - 86400000, "exam_date must not be in the past"),
      hours_per_day: z.coerce.number().min(0.5).max(10).default(2),
    }),
  }),
  generate,
);
router.patch(
  "/tasks/:index",
  writeLimiter,
  validateLegacy({ params: z.object({ index: z.coerce.number().int().min(0).max(6) }), body: z.object({ completed: z.boolean() }) }),
  updateTask,
);

export default router;
