import watchHistoryService from "../services/watchHistoryService.js";

class WatchHistoryController {
  async getContinueWatching(req, res) {
    try {
      const { is_promo = "true", profile_id } = req.query;

      const userId = req.user?._id || req.user?.id;

      if (!profile_id || profile_id === "undefined") {
        return res.status(400).json({
          statusCode: 400,
          message: "profile_id is required",
          status: "error",
          error: true,
        });
      }

      if (!userId) {
        return res.status(401).json({
          statusCode: 401,
          message: "User not authenticated",
          status: "error",
          error: true,
        });
      }

      const result = await watchHistoryService.getContinueWatching(
        userId,
        profile_id,
        is_promo === "true",
        req,
      );

      return res.status(200).json({
        statusCode: 200,
        message: "My Watch History fetched",
        status: "success",
        response: {
          data: result.data,
          recordsPerPage: result.data.length,
          total: result.total,
        },
        error: false,
      });
    } catch (error) {
      console.error("Error in getContinueWatching:", error);
      return res.status(500).json({
        statusCode: 500,
        message: error.message || "Internal server error",
        status: "error",
        error: true,
      });
    }
  }

  async updateWatchProgress(req, res) {
    try {
      const {
        profile_id,
        media_id,
        watched_duration = 0,
        video_duration = null,
        play_time = 0,
      } = req.body;

      if (!profile_id || profile_id === "undefined") {
        return res.status(400).json({
          statusCode: 400,
          message: "profile_id is required",
          status: "error",
          error: true,
        });
      }

      if (!media_id) {
        return res.status(400).json({
          statusCode: 400,
          message: "media_id is required",
          status: "error",
          error: true,
        });
      }

      const userId = req.user?._id || req.user?.id;

      if (!userId) {
        return res.status(401).json({
          statusCode: 401,
          message: "User not authenticated",
          status: "error",
          error: true,
        });
      }

      const result = await watchHistoryService.updateWatchProgress(
        userId,
        {
          media_id,
          profile_id,
          watched_duration: parseInt(watched_duration) || 0,
          video_duration: video_duration ? parseInt(video_duration) : null,
          play_time: parseInt(play_time) || 0,
        },
        req,
      );

      return res.status(200).json({
        statusCode: 200,
        message: "Watch progress updated successfully",
        status: "success",
        response: result,
        error: false,
      });
    } catch (error) {
      console.error("Error in updateWatchProgress:", error);
      return res.status(500).json({
        statusCode: 500,
        message: error.message || "Internal server error",
        status: "error",
        error: true,
      });
    }
  }

  async clearWatchHistory(req, res) {
    try {
      const { profile_id } = req.body;

      if (!profile_id || profile_id === "undefined") {
        return res.status(400).json({
          statusCode: 400,
          message: "profile_id is required",
          status: "error",
          error: true,
        });
      }

      const userId = req.user?._id || req.user?.id;

      if (!userId) {
        return res.status(401).json({
          statusCode: 401,
          message: "User not authenticated",
          status: "error",
          error: true,
        });
      }

      const result = await watchHistoryService.clearWatchHistory(
        userId,
        profile_id,
      );

      return res.status(200).json({
        statusCode: 200,
        message: "Watch history cleared successfully",
        status: "success",
        response: result,
        error: false,
      });
    } catch (error) {
      console.error("Error in clearWatchHistory:", error);
      return res.status(500).json({
        statusCode: 500,
        message: error.message || "Internal server error",
        status: "error",
        error: true,
      });
    }
  }

  async deleteSingleWatchHistory(req, res) {
    try {
      const { media_id } = req.params;
      const { profile_id } = req.body;

      if (!profile_id || profile_id === "undefined") {
        return res.status(400).json({
          statusCode: 400,
          message: "profile_id is required",
          status: "error",
          error: true,
        });
      }

      if (!media_id) {
        return res.status(400).json({
          statusCode: 400,
          message: "media_id is required",
          status: "error",
          error: true,
        });
      }

      const userId = req.user?._id || req.user?.id;

      if (!userId) {
        return res.status(401).json({
          statusCode: 401,
          message: "User not authenticated",
          status: "error",
          error: true,
        });
      }

      const result = await watchHistoryService.deleteSingleWatchHistory(
        userId,
        profile_id,
        media_id,
      );

      return res.status(200).json({
        statusCode: 200,
        message: "Watch history deleted successfully",
        status: "success",
        response: result,
        error: false,
      });
    } catch (error) {
      console.error("Error in deleteSingleWatchHistory:", error);
      return res.status(500).json({
        statusCode: 500,
        message: error.message || "Internal server error",
        status: "error",
        error: true,
      });
    }
  }
}

export default new WatchHistoryController();
