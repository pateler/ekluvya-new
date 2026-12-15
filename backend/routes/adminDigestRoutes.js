// POST /api/admin/digests/run?dryRun=true  (admin only). Works on a LOCAL database only: it refuses staging and production.
import express from "express";
import { anyAuth } from "../middleware/anyAuth.js";
import { requireRole } from "../middleware/rbac.js";
import { portalWrite } from "../middleware/portalLimits.js";
import { mongoTarget, isProductionDeploy } from "../lib/safety.js";
import { runWeeklyDigestJob } from "../jobs/weeklyDigestJob.js";

const router = express.Router();
router.post("/digests/run", anyAuth, requireRole("admin"), portalWrite, async (req, res) => {
  const target = mongoTarget();
  console.log(`[admin digests] database "${target.dbName}" (${target.local ? "local" : "remote"})`);
  if (!target.local || isProductionDeploy()) return res.status(403).json({ success: false, message: "This tool runs on a local database only" });
  const dryRun = String(req.query.dryRun ?? "true") !== "false";
  return res.json({ success: true, data: await runWeeklyDigestJob({ force: true, dryRun, backoffMs: 0 }) });
});
export default router;
