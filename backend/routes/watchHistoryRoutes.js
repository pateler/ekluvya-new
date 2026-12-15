import express from "express";
const router = express.Router();
import watchHistoryController from "../controllers/watchHistoryController.js";
import { protect } from "../middleware/authMiddleware.js";
import { studentOnly } from "../middleware/rbac.js";

router.get("/", protect, studentOnly, watchHistoryController.getContinueWatching);

router.post(
  "/progress",
  protect,
  studentOnly,
  watchHistoryController.updateWatchProgress,
);

router.delete(
  "/clear",
  protect,
  studentOnly,
  watchHistoryController.clearWatchHistory,
);

router.delete(
  "/:media_id",
  protect,
  studentOnly,
  watchHistoryController.deleteSingleWatchHistory,
);

export default router;
