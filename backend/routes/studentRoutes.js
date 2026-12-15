// Student linking API, mounted at /api/student. Paths as in
// docs/role-based-access-plan.md §2.9 (plus DELETE /links/:linkId: a student may
// remove a linked parent, not a teacher).
// requireRole("student") also admits accounts with no role stored (lib/roles.js).
import express from "express";
import rateLimit from "express-rate-limit";
import { protect } from "../middleware/authMiddleware.js";
import { requireRole } from "../middleware/rbac.js";
import {
  cancelLinkCode,
  createLinkCode,
  getMyLinks,
  removeParentLink,
} from "../controllers/studentLinkController.js";

const router = express.Router();

// On top of the service's 30-second gap between codes. Runs after protect, so it is
// keyed by the student's account, not by IP.
// shortcut: in-memory counters are per process and reset on restart; switch to a
// shared store if the API runs on more than one instance.
const createCodeLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: (req) => `student-link-code:${req.user?._id}`,
  message: { success: false, message: "Too many codes created. Please try again later." },
});

router.use(protect, requireRole("student"));

router.get("/links", getMyLinks);
router.delete("/links/:linkId", removeParentLink);
router.post("/link-codes", createCodeLimiter, createLinkCode);
router.delete("/link-codes", cancelLinkCode);

export default router;
