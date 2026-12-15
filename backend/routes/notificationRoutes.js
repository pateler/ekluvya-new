// /api/notifications: the header bell for any signed-in role. Own notifications only.
import express from "express";
import { z } from "zod";
import { anyAuth } from "../middleware/anyAuth.js";
import { portalRead, portalWrite } from "../middleware/portalLimits.js";
import { validateLegacy } from "../middleware/v1Validate.js";
import { listInbox, markRead } from "../services/notificationInboxService.js";

const router = express.Router();
const oid = z.string().regex(/^[a-f0-9]{24}$/i);
router.use(anyAuth);
router.get(
  "/",
  portalRead,
  validateLegacy({ query: z.object({ unread: z.enum(["true", "false"]).optional(), page: z.coerce.number().int().min(1).max(1000).default(1), limit: z.coerce.number().int().min(1).max(100).default(20) }) }),
  async (req, res) => res.json({ success: true, data: await listInbox(req.user._id, { unread: req.query.unread === "true", page: req.query.page, limit: req.query.limit }) }),
);
router.post(
  "/read",
  portalWrite,
  validateLegacy({ body: z.union([z.object({ all: z.literal(true) }), z.object({ ids: z.array(oid).min(1).max(100) })]) }),
  async (req, res) => res.json({ success: true, data: await markRead(req.user._id, { ids: req.body.ids, all: req.body.all === true }) }),
);
export default router;
