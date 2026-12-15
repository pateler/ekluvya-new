// Parent API v2, mounted at /api/parent/v2 (the old /api/parent routes and shapes are untouched).
// Auth: anyAuth (old Bearer or new cookie) -> role parent -> (child routes) active link. Limits: reads 120/min,
// writes 30/min, link-by-code 5/10 min, summary regeneration 6/hour. Every input is validated.
import express from "express";
import { z } from "zod";
import { anyAuth } from "../middleware/anyAuth.js";
import { requireParent, requireParentOfChild } from "../middleware/requireParentOfChild.js";
import { portalAi, portalLink, portalRead, portalWrite } from "../middleware/portalLimits.js";
import { validateLegacy } from "../middleware/v1Validate.js";
import * as c from "../controllers/parentPortalController.js";

const router = express.Router();
const oid = z.string().regex(/^[a-f0-9]{24}$/i, "Invalid id");
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const lang = z.enum(["en", "hi"]).default("en");
const isoWeek = z.string().regex(/^\d{4}-W\d{2}$/);
const paging = { page: z.coerce.number().int().min(1).max(1000).default(1), limit: z.coerce.number().int().min(1).max(100).default(20) };
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const q = (shape) => validateLegacy({ query: z.object(shape) });

router.use(anyAuth, requireParent);

router.get("/children", portalRead, c.children);
router.post("/children/link", portalLink, validateLegacy({ body: z.object({ code: z.string().trim().min(6).max(16), relation: z.enum(["mother", "father", "guardian", "other"]).optional(), consent: z.literal(true) }) }), c.link);

const child = [requireParentOfChild];
router.delete("/children/:childId/link", portalWrite, ...child, validateLegacy({ body: z.object({ confirm: z.literal("UNLINK") }) }), c.unlink);
router.get("/children/:childId/overview", portalRead, ...child, c.overview);
router.get("/children/:childId/progress", portalRead, ...child, q({ subject: z.string().max(100).optional(), sort: z.enum(["percent", "title", "mastery"]).default("percent"), order: z.enum(["asc", "desc"]).default("desc"), ...paging }), c.progress);
router.get("/children/:childId/results", portalRead, ...child, q({ subject: z.string().max(100).optional(), from: day.optional(), to: day.optional(), ...paging }), c.results);
router.get("/children/:childId/performance", portalRead, ...child, c.performance);
router.get("/children/:childId/digest", portalRead, ...child, q({ week: isoWeek.optional(), lang }), c.digest);
router.post("/children/:childId/digest/regenerate", portalAi, ...child, validateLegacy({ body: z.object({ lang, week: isoWeek.optional() }) }), c.regenerate);
router.post("/children/:childId/digest/report", portalWrite, ...child, validateLegacy({ body: z.object({ reason: z.string().trim().min(3).max(500), lang, week: isoWeek.optional() }) }), c.reportDigest);

router.get("/settings", portalRead, c.getSettings);
router.put(
  "/settings",
  portalWrite,
  validateLegacy({
    body: z.object({
      digest_enabled: z.boolean().optional(),
      channels: z.array(z.enum(["email", "whatsapp", "inapp"])).min(1).max(3).optional(),
      language: z.enum(["en", "hi"]).optional(),
      quiet_hours: z.object({ start: hhmm.optional(), end: hhmm.optional() }).optional(),
      consents: z.array(z.object({ student_id: oid, granted: z.boolean() })).max(10).optional(),
      child_overrides: z.array(z.object({ student_id: oid, digest_enabled: z.boolean() })).max(10).optional(),
    }),
  }),
  c.putSettings,
);

export default router;
