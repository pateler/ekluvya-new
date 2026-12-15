// routes/courseRoutes.js - Fixed version with correct model names
import express from "express";
import { protect, authorize } from "../middleware/authMiddleware.js";
import { isAuthOrUnauth } from "../services/authService.js";
import { studentOnly } from "../middleware/rbac.js";
import { languageMiddleware } from "../middleware/languageMiddleware.js";
import {
  getHomeData,
  getStreamCollectionById,
  getAllCourses,
  getCourseDetails,
  getCourseVideoCount,
  getSubjectList,
  getAllChapterList,
  searchVideos,
  getClassList,
  getProviderList,
  getProviderCategoriesById,
  getChannelList,
  getChannelCategoriesById,
  getCoursesCount,
  upsertBookmark,
  getWatchLaterData,
  saveHomeData,
  getHomeConfigData,
  refreshHomeCache,
} from "../controllers/courseController.js";

const router = express.Router();

router.get("/get-home-data", languageMiddleware, getHomeData);
router.get(
  "/get-course-list-by-id/:id",
  languageMiddleware,
  getStreamCollectionById,
);
router.get("/get-all-courses", languageMiddleware, getAllCourses);
router.get("/get-course-details/:id", languageMiddleware, getCourseDetails);
router.get(
  "/get-course-video-count/:courseId",
  languageMiddleware,
  getCourseVideoCount,
);
router.get("/get-home-config", languageMiddleware, getHomeConfigData);
router.get("/subjects", languageMiddleware, getSubjectList);
router.get("/all/chapterlist", languageMiddleware, getAllChapterList);
router.get("/search-videos", languageMiddleware, searchVideos);
router.get("/classes", languageMiddleware, getClassList);
router.get("/provider-list", languageMiddleware, getProviderList);
router.get(
  "/provider-list/all/:id",
  languageMiddleware,
  getProviderCategoriesById,
);
router.get(
  "/channel-list",
  isAuthOrUnauth(),
  languageMiddleware,
  getChannelList,
);
router.get(
  "/channel-list/all/:id",
  languageMiddleware,
  getChannelCategoriesById,
);
router.get("/mapped-count", languageMiddleware, getCoursesCount);
// Rewrites the stored home config and recomputes the catalogue: platform admins only.
router.get(
  "/savehome-data",
  protect,
  authorize("admin", "super_admin"),
  languageMiddleware,
  saveHomeData,
);
router.get("/gethome-data", languageMiddleware, getHomeData);
router.get("/gethome-configdata", languageMiddleware, getHomeConfigData);
router.get("/bookmark-list", protect, studentOnly, languageMiddleware, getWatchLaterData);
router.put("/bookmark", protect, studentOnly, languageMiddleware, upsertBookmark);
router.post(
  "/refresh-cache",
  protect,
  authorize("admin", "super_admin"),
  refreshHomeCache,
);

export default router;
