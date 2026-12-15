// routes/leadRoutes.js
import express from "express";
import rateLimit from "express-rate-limit";
import { protect, authorize } from "../middleware/authMiddleware.js";
import {
  createLead,
  getAllLeads,
  getLeadById,
  getLeadByPhone,
  updateLead,
  deleteLead,
} from "../controllers/leadController.js";

const router = express.Router();

// Lead records hold prospects' names, phones and emails: platform admins only.
const platformAdminOnly = [protect, authorize("admin", "super_admin")];

// shortcut: in-memory counters are per process and reset on restart; switch to a
// shared store if the API runs on more than one instance.
const HOUR = 60 * 60 * 1000;
const leadLimiter = (limit, keyGenerator) =>
  rateLimit({
    windowMs: HOUR,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
      success: false,
      message: "Too many submissions. Please try again later.",
    },
    ...(keyGenerator ? { keyGenerator } : {}),
  });
// Per number stops WhatsApp spam to one person; per IP caps a single script.
const leadPerPhone = leadLimiter(
  3,
  (req) => `lead:${String(req.body?.phone || "").replace(/\D/g, "").slice(-10)}`,
);
const leadPerIp = leadLimiter(20);

router.post("/create", leadPerIp, leadPerPhone, createLead);

router.get("/", ...platformAdminOnly, getAllLeads);
router.get("/:id", ...platformAdminOnly, getLeadById);
router.get("/phone/:phone", ...platformAdminOnly, getLeadByPhone);
router.put("/:id", ...platformAdminOnly, updateLead);
router.delete("/:id", ...platformAdminOnly, deleteLead);

export default router;
