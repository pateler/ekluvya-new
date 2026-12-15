// controllers/ratingController.js
import ratingService, { RatingError, getTeacherComparison } from "../services/ratingService.js";

const sendError = (res, error, context) => {
  if (error instanceof RatingError) {
    return res.status(error.statusCode).json({
      statusCode: error.statusCode,
      message: error.message,
      code: error.code,
      status: "error",
      error: true,
    });
  }
  console.error(`Error in ${context}:`, error);
  return res.status(500).json({
    statusCode: 500,
    message: "Internal server error",
    status: "error",
    error: true,
  });
};

const requireUserId = (req, res) => {
  const userId = req.user?._id || req.user?.id;
  if (!userId) {
    res.status(401).json({
      statusCode: 401,
      message: "User not authenticated",
      status: "error",
      error: true,
    });
    return null;
  }
  return userId;
};

class RatingController {
  // GET /api/ratings/:media_id?profile_id=...
  async getMyRating(req, res) {
    try {
      const userId = requireUserId(req, res);
      if (!userId) return;

      const result = await ratingService.getMyRating(userId, {
        profile_id: String(req.query.profile_id || ""),
        media_id: String(req.params.media_id || ""),
      });

      return res.status(200).json({
        statusCode: 200,
        message: "Rating fetched",
        status: "success",
        response: result,
        error: false,
      });
    } catch (error) {
      return sendError(res, error, "getMyRating");
    }
  }

  // POST /api/ratings  { profile_id, media_id, rating_points, feed_back? }
  async submitRating(req, res) {
    try {
      const userId = requireUserId(req, res);
      if (!userId) return;

      const { profile_id, media_id, rating_points, feed_back } = req.body || {};
      const result = await ratingService.submitRating(userId, {
        profile_id: String(profile_id || ""),
        media_id: String(media_id || ""),
        rating_points,
        feed_back,
      });

      return res.status(result.is_new ? 201 : 200).json({
        statusCode: result.is_new ? 201 : 200,
        message: result.is_new ? "Rating submitted" : "Rating updated",
        status: "success",
        response: result,
        error: false,
      });
    } catch (error) {
      return sendError(res, error, "submitRating");
    }
  }
}

export default new RatingController();

// F10 addition. GET /api/ratings/teachers/compare?course_id=
export const compareTeachers = async (req, res) => {
  try {
    const courseId = String(req.query.course_id || "");
    if (!/^[a-f\d]{24}$/i.test(courseId)) {
      return res.status(422).json({ statusCode: 422, message: "course_id is required", status: "error", response: {}, error: true });
    }
    const data = await getTeacherComparison(courseId);
    return res.status(200).json({ statusCode: 200, message: "success", status: "success", response: data, error: false });
  } catch (error) {
    console.error("compareTeachers error:", error.message);
    return res.status(500).json({ statusCode: 500, message: "Something went wrong", status: "error", response: {}, error: true });
  }
};
