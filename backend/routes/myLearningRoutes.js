// new file. Mounted at /api/my-learning (MY-LEARNING-API.md). Student role + active profile on every route;
// per-user limits: reads 120/min, writes 30/min.
//   GET /overview · PUT /goal { videosPerDay } · GET /chapters?subject=&state=&sort= · GET /list?tab=&q=&subject=&chapter=&sort=
//   GET /badges/summary · GET /groups · POST /groups { name, class_slug } · POST /groups/join { invite_code }
//   GET /groups/:id · POST /groups/:id/report { memberRef?, reason, note? } · GET /live?when= · GET /reports/summary?lang=
import express from "express";
import { z } from "zod";
import { learnerAuth } from "../middleware/anyAuth.js";
import { studentOnlyStrict } from "../middleware/rbac.js";
import { portalRead, portalWrite } from "../middleware/portalLimits.js";
import { validateLegacy } from "../middleware/v1Validate.js";
import { idParams, objectId, pageQuery } from "../lib/featureSchemas.js";
import { REPORT_REASONS } from "../models/GroupReport.js";
import { GOAL_VIDEO_OPTIONS } from "../config/myLearning.js";
import * as c from "../controllers/myLearningController.js";

const router = express.Router();
router.use(learnerAuth, studentOnlyStrict);

router.get("/overview", portalRead, c.overview);
router.put(
  "/goal",
  portalWrite,
  validateLegacy({
    body: z.object({
      videosPerDay: z.coerce.number().int().refine((n) => GOAL_VIDEO_OPTIONS.includes(n), `videosPerDay must be one of ${GOAL_VIDEO_OPTIONS.join(", ")}`),
    }),
  }),
  c.goal,
);
router.get(
  "/chapters",
  portalRead,
  validateLegacy({
    query: pageQuery.and(
      z.object({
        subject: objectId.optional(),
        state: z.enum(["all", "in_progress", "completed", "not_started"]).optional(),
        sort: z.enum(["recent", "progress", "syllabus"]).optional(),
      }),
    ),
  }),
  c.chapters,
);
router.get(
  "/list",
  portalRead,
  validateLegacy({
    query: pageQuery.and(
      z.object({
        tab: z.enum(["videos", "notes"]).optional(),
        q: z.string().trim().max(100).optional(),
        subject: objectId.optional(),
        chapter: objectId.optional(),
        sort: z.enum(["recent", "subject"]).optional(),
      }),
    ),
  }),
  c.list,
);

router.get("/badges/summary", portalRead, c.badgeSummary);

router.get("/groups", portalRead, validateLegacy({ query: pageQuery }), c.groups);
router.post(
  "/groups",
  portalWrite,
  validateLegacy({ body: z.object({ name: z.string().trim().min(3).max(60), class_slug: z.string().trim().min(1).max(60).default("general") }) }),
  c.createGroup,
);
router.post("/groups/join", portalWrite, validateLegacy({ body: z.object({ invite_code: z.string().trim().regex(/^[A-Za-z0-9]{6,8}$/, "Invalid invite code") }) }), c.joinGroup);
router.get("/groups/:id", portalRead, validateLegacy({ params: idParams("id") }), c.group);
router.post(
  "/groups/:id/report",
  portalWrite,
  validateLegacy({
    params: idParams("id"),
    body: z.object({
      memberRef: z.string().regex(/^[a-f\d]{20}$/, "Invalid memberRef").optional(),
      reason: z.enum(REPORT_REASONS),
      note: z.string().trim().max(500).optional(),
    }),
  }),
  c.reportGroup,
);

router.get("/live", portalRead, validateLegacy({ query: pageQuery.and(z.object({ when: z.enum(["upcoming", "past"]).default("upcoming") })) }), c.live);

router.get("/reports/summary", portalRead, validateLegacy({ query: z.object({ lang: z.enum(["en", "hi"]).default("en") }).passthrough() }), c.reports);

export default router;
