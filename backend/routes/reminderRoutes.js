// new file (F3). Mounted at /api/reminders.
//   GET /preferences
//   PUT /preferences   { enabled?, channels?: { whatsapp?, email?, in_app? }, preferred_time?: "HH:MM",
//                        quiet_hours?: { start?, end? } }   (times are IST)
//   GET /inbox         ?page=&limit=   in-app reminders
import express from "express";
import { z } from "zod";
import { learnerAuth } from "../middleware/anyAuth.js";
import { studentOnlyStrict } from "../middleware/rbac.js";
import { writeLimiter } from "../middleware/rateLimiters.js";
import { validateLegacy } from "../middleware/v1Validate.js";
import { pageQuery } from "../lib/featureSchemas.js";
import { getPrefs, inbox, updatePrefs } from "../controllers/reminderController.js";

const router = express.Router();
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM (24h, IST)");

router.use(learnerAuth, studentOnlyStrict);

router.get("/preferences", getPrefs);
router.put(
  "/preferences",
  writeLimiter,
  validateLegacy({
    body: z.object({
      enabled: z.boolean().optional(),
      channels: z.object({ whatsapp: z.boolean().optional(), email: z.boolean().optional(), in_app: z.boolean().optional() }).optional(),
      preferred_time: hhmm.optional(),
      quiet_hours: z.object({ start: hhmm.optional(), end: hhmm.optional() }).optional(),
    }),
  }),
  updatePrefs,
);
router.get("/inbox", validateLegacy({ query: pageQuery }), inbox);

export default router;
