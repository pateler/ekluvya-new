// new file. My Learning study planner (MY-LEARNING-API.md §3), mounted at /api/planner BEFORE the old F13 router.
// Middleware is attached per route (not router.use) so requests for the old routes (GET /, POST /generate,
// PATCH /tasks/:index) pass straight through to the untouched F13 router.
// Limits: reads 120/min, writes 30/min, preview + create 20/min.
import express from "express";
import { z } from "zod";
import { learnerAuth } from "../middleware/anyAuth.js";
import { studentOnlyStrict } from "../middleware/rbac.js";
import { portalPlan, portalRead, portalWrite } from "../middleware/portalLimits.js";
import { validateLegacy } from "../middleware/v1Validate.js";
import { objectId, pageQuery } from "../lib/featureSchemas.js";
import { PLANNER } from "../config/planner.js";
import { addDays, istDay } from "../lib/istDay.js";
import * as c from "../controllers/learnerPlannerController.js";

const router = express.Router();
const guard = [learnerAuth, studentOnlyStrict];
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");

export const planInput = z
  .object({
    examDate: day.refine((d) => d > istDay() && d <= addDays(istDay(), PLANNER.MAX_EXAM_DAYS), `examDate must be from tomorrow to ${PLANNER.MAX_EXAM_DAYS} days ahead`),
    hoursPerDay: z.coerce
      .number()
      .min(PLANNER.MIN_HOURS)
      .max(PLANNER.MAX_HOURS)
      .refine((h) => Number.isInteger(h / PLANNER.HOURS_STEP), `hoursPerDay must be in steps of ${PLANNER.HOURS_STEP}`),
    studyDays: z
      .array(z.number().int().min(1).max(7))
      .min(1)
      .max(7)
      .refine((d) => new Set(d).size === d.length, "studyDays must be unique"),
    courseRef: objectId,
    classRef: objectId,
    scopeType: z.enum(["syllabus", "subjects", "chapters"]),
    subjectRefs: z.array(objectId).max(PLANNER.MAX_SUBJECTS).default([]),
    chapterRefs: z.array(objectId).max(PLANNER.MAX_CHAPTERS).default([]),
    options: z
      .object({
        startToday: z.boolean().default(false),
        prioritiseWeak: z.boolean().default(true),
        revisionDays: z.number().int().min(0).max(PLANNER.MAX_REVISION_DAYS).default(PLANNER.DEFAULT_REVISION_DAYS),
        speedFactor: z
          .number()
          .refine((f) => PLANNER.SPEED_FACTORS.includes(f), `speedFactor must be one of ${PLANNER.SPEED_FACTORS.join(", ")}`)
          .default(1),
      })
      .default({}),
  })
  .superRefine((v, ctx) => {
    if (v.scopeType === "subjects" && !v.subjectRefs.length) ctx.addIssue({ code: "custom", path: ["subjectRefs"], message: "subjectRefs: choose at least one subject" });
    if (v.scopeType === "chapters" && !v.chapterRefs.length) ctx.addIssue({ code: "custom", path: ["chapterRefs"], message: "chapterRefs: choose at least one chapter" });
  });

const planName = z.string().trim().min(3, "name must be 3-60 characters").max(60, "name must be 3-60 characters");
const planId = z.object({ id: objectId });

router.get(
  "/options",
  ...guard,
  portalRead,
  validateLegacy({
    query: z.object({
      level: z.enum(["school", "college"]).optional(),
      courseRef: objectId.optional(),
      classRef: objectId.optional(),
      subjectRefs: z
        .string()
        .max(50 * 25)
        .regex(/^[a-f\d]{24}(,[a-f\d]{24})*$/i, "subjectRefs: comma-separated ids")
        .optional(),
    }),
  }),
  c.options,
);
router.post("/preview", ...guard, portalPlan, validateLegacy({ body: planInput }), c.preview);
router.post("/plans", ...guard, portalPlan, validateLegacy({ body: planInput.and(z.object({ name: planName.optional() })) }), c.create);
router.get("/plans", ...guard, portalRead, validateLegacy({ query: pageQuery }), c.list);
router.get("/plans/:id", ...guard, portalRead, validateLegacy({ params: planId, query: z.object({ week: day.optional() }) }), c.get);
router.put(
  "/plans/:id",
  ...guard,
  portalWrite,
  validateLegacy({
    params: planId,
    body: z
      .object({ name: planName.optional(), saved: z.literal(true).optional(), input: planInput.optional() })
      .refine((b) => b.name !== undefined || b.saved !== undefined || b.input !== undefined, "Send name, saved or input"),
  }),
  c.update,
);
for (const [path, handler] of [
  ["primary", c.primary],
  ["pause", c.pause],
  ["resume", c.resume],
  ["duplicate", c.duplicate],
  ["reschedule", c.reschedule],
]) {
  router.post(`/plans/:id/${path}`, ...guard, portalWrite, validateLegacy({ params: planId }), handler);
}
router.delete("/plans/:id", ...guard, portalWrite, validateLegacy({ params: planId }), c.remove);
router.post(
  "/plans/:id/sessions/:sessionId/items/:itemId/complete",
  ...guard,
  portalWrite,
  validateLegacy({
    params: z.object({
      id: objectId,
      sessionId: z.string().regex(/^\d{8}-\d{1,4}$/, "Invalid session id"),
      itemId: z.string().regex(/^[vfpr]-[a-f\d]{24}$/i, "Invalid item id"),
    }),
  }),
  c.complete,
);

export default router;
