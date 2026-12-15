// new file (F17). Mounted at /api/live.
//   GET    /                    upcoming sessions (join_url only when registered)
//   GET    /mine                my registrations
//   POST   /:id/register        register (capacity enforced)
//   DELETE /:id/register        cancel my registration
//   POST   /                    teacher/admin: { title, faculty_name, scheduled_at, join_url, duration_min?, capacity?, chapter_slug?, description? }
//   POST   /:id/cancel          teacher/admin: cancel the session
import express from "express";
import { z } from "zod";
import { anyAuth, learnerAuth } from "../middleware/anyAuth.js";
import { requireRole, studentOnlyStrict } from "../middleware/rbac.js";
import { writeLimiter } from "../middleware/rateLimiters.js";
import { validateLegacy } from "../middleware/v1Validate.js";
import { idParams, pageQuery } from "../lib/featureSchemas.js";
import * as c from "../controllers/liveController.js";

const router = express.Router();
const learner = [learnerAuth, studentOnlyStrict];
const staff = [anyAuth, requireRole("teacher", "admin"), writeLimiter];

router.get("/", ...learner, validateLegacy({ query: pageQuery }), c.list);
router.get("/mine", ...learner, validateLegacy({ query: pageQuery }), c.mine);
router.post("/:id/register", ...learner, writeLimiter, validateLegacy({ params: idParams("id") }), c.register);
router.delete("/:id/register", ...learner, writeLimiter, validateLegacy({ params: idParams("id") }), c.cancel);
router.post(
  "/",
  ...staff,
  validateLegacy({
    body: z.object({
      title: z.string().trim().min(3).max(150),
      description: z.string().trim().max(1000).optional(),
      chapter_slug: z.string().trim().max(150).optional(),
      faculty_name: z.string().trim().min(2).max(100),
      scheduled_at: z.string().datetime({ offset: true }).refine((d) => Date.parse(d) > Date.now(), "scheduled_at must be in the future"),
      duration_min: z.coerce.number().int().min(10).max(240).default(45),
      join_url: z.string().url().refine((u) => u.startsWith("https://"), "join_url must be https"),
      capacity: z.coerce.number().int().min(1).max(10000).optional(),
    }),
  }),
  c.create,
);
router.post("/:id/cancel", ...staff, validateLegacy({ params: idParams("id") }), c.cancelSession);

export default router;
