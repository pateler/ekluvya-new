import express from "express";
import { optionalAuth } from "../middleware/authMiddleware.js";
import {
  getVideoProvidersForChapter,
  getVideoStream,
  getVideoDetails,
  getVideoSegment,
  authorizeVideoSegment,
} from "../controllers/videoController.js";

const router = express.Router();

router.get("/providers", getVideoProvidersForChapter);
router.get("/stream/:mediaId", optionalAuth, getVideoStream);
// was unauthenticated, so paid video segments could be fetched by anyone with a media
// id. Now the same rule as /stream (sign-in, and a subscription for locked videos past the free
// preview), cached per user and video for 5 minutes. VIDEO_SEGMENT_AUTH=false restores the old
// behaviour if an old player cannot send the token with segment requests.
router.get('/segment/:mediaId/:segment', optionalAuth, authorizeVideoSegment, getVideoSegment);
router.get("/details/:mediaId", optionalAuth, getVideoDetails);

export default router;
