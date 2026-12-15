// controllers/courseController.js
import { sendRsp, responseHandler } from "../lib/response.js";
import * as courseService from "../services/courseService.js";
import HomepageResponse from "../models/HomepageResponse.js";
import HomepageConfig from "../models/HomepageConfig.js";

const HOME_DATA_TTL_MS = 60 * 1000;
const homeDataCache = new Map();

export const getHomeData = async (req, res) => {
  try {
    const page = parseInt(req.query.page, 10) || 1;
    const limit = parseInt(req.query.limit, 10) || 3;
    const insidePage = parseInt(req.query.inside_page, 10) || 1;
    const insideLimit = parseInt(req.query.inside_limit, 10) || 10;
    const cacheKey = `${page}:${limit}:${insidePage}:${insideLimit}`;
    const cached = homeDataCache.get(cacheKey);
    if (cached && cached.expires > Date.now()) {
      return sendRsp(res, 200, req.trans("data_fetched"), cached.data);
    }

    const result = await courseService.getStreamCollectionsWithCourses(req, {
      page,
      limit,
      insidePage,
      insideLimit,
    });

    if (homeDataCache.size > 100) homeDataCache.clear();
    homeDataCache.set(cacheKey, {
      data: result,
      expires: Date.now() + HOME_DATA_TTL_MS,
    });

    return sendRsp(res, 200, req.trans("data_fetched"), result);
  } catch (error) {
    console.error("Error in getHomeData:", error);
    return sendRsp(res, 500, req.trans("something_went_wrong"), {}, error);
  }
};

export const getStreamCollectionById = async (req, res) => {
  try {
    const { id } = req.params;
    const page = parseInt(req.query.page, 10) || 1;
    const limit = parseInt(req.query.limit, 10) || 10;

    if (!id) {
      return sendRsp(res, 400, req.trans("stream_id_required"));
    }

    const result = await courseService.getStreamCollectionById(id, req, {
      page,
      limit,
    });

    if (!result) {
      return sendRsp(res, 404, req.trans("stream_not_found"));
    }

    const response = responseHandler(
      result,
      result.total,
      page,
      result.totalPages,
    );
    response.category = response.data;
    delete response.data;

    return sendRsp(res, 200, req.trans("data_fetched"), response);
  } catch (error) {
    console.error("Error in getStreamCollectionById:", error);
    return sendRsp(res, 500, req.trans("something_went_wrong"), {}, error);
  }
};

export const getAllCourses = async (req, res) => {
  try {
    const page = parseInt(req.query.page, 10) || 1;
    const limit = parseInt(req.query.limit, 10) || 20;
    const search = req.query.search || "";

    const result = await courseService.getAllCourses({ page, limit, search });

    return sendRsp(res, 200, req.trans("data_fetched"), result);
  } catch (error) {
    console.error("Error in getAllCourses:", error);
    return sendRsp(res, 500, req.trans("something_went_wrong"), {}, error);
  }
};

export const getCourseDetails = async (req, res) => {
  try {
    const { id } = req.params;

    if (!id) {
      return sendRsp(res, 400, req.trans("course_id_required"));
    }

    const result = await courseService.getCourseById(id, req);

    if (!result) {
      return sendRsp(res, 404, req.trans("course_not_found"));
    }

    return sendRsp(res, 200, req.trans("data_fetched"), result);
  } catch (error) {
    console.error("Error in getCourseDetails:", error);
    return sendRsp(res, 500, req.trans("something_went_wrong"), {}, error);
  }
};

export const getCourseVideoCount = async (req, res) => {
  try {
    const { courseId } = req.params;

    if (!courseId) {
      return sendRsp(res, 400, req.trans("course_id_required"));
    }

    const count = await courseService.getVideoCountByCourseId(courseId);

    return sendRsp(res, 200, req.trans("data_fetched"), {
      courseId,
      videoCount: count,
    });
  } catch (error) {
    console.error("Error in getCourseVideoCount:", error);
    return sendRsp(res, 500, req.trans("something_went_wrong"), {}, error);
  }
};

export const getSubjectList = async (req, res) => {
  try {
    const page = parseInt(req.query.page, 10) || 1;
    const limit = parseInt(req.query.limit, 10) || 3;
    const insidePage = parseInt(req.query.inside_page, 10) || 1;
    const insideLimit = parseInt(req.query.inside_limit, 10) || 10;

    const result = await courseService.getSubjectList(req, {
      page,
      limit,
      insidePage,
      insideLimit,
    });

    return sendRsp(res, 200, req.trans("data_fetched"), result);
  } catch (error) {
    console.error("Error in getSubjectList:", error);
    return sendRsp(res, 500, req.trans("fetch_failed"), {}, error);
  }
};

export const getAllChapterList = async (req, res) => {
  try {
    const result = await courseService.getAllChapterList(req);

    return sendRsp(res, 200, req.trans("data_fetched"), result);
  } catch (error) {
    console.error("Error in getAllChapterList:", error);
    return sendRsp(res, 500, req.trans("fetch_failed"), {}, error);
  }
};

export const searchVideos = async (req, res) => {
  try {
    const page = parseInt(req.query.page, 10) || 1;
    const limit = parseInt(req.query.limit, 10) || 20;
    const result = await courseService.searchVideos(req, { page, limit });

    return sendRsp(res, 200, req.trans("data_fetched"), result);
  } catch (error) {
    console.error("Error in searchVideos:", error);
    return sendRsp(res, 500, req.trans("fetch_failed"), {}, error);
  }
};

export const getClassList = async (req, res) => {
  try {
    const page = parseInt(req.query.page, 10) || 1;
    const limit = parseInt(req.query.limit, 10) || 3;

    const result = await courseService.getClassList(req, { page, limit });

    return sendRsp(res, 200, req.trans("data_fetched"), result);
  } catch (error) {
    console.error("Error in getClassList:", error);
    return sendRsp(res, 500, req.trans("fetch_failed"), {}, error);
  }
};

export const getProviderList = async (req, res) => {
  try {
    const page = parseInt(req.query.page, 10) || 1;
    const limit = parseInt(req.query.limit, 10) || 3;
    const insidePage = parseInt(req.query.inside_page, 10) || 1;
    const insideLimit = parseInt(req.query.inside_limit, 10) || 10;

    const result = await courseService.getProviderList(req, {
      page,
      limit,
      insidePage,
      insideLimit,
    });

    return sendRsp(res, 200, req.trans("data_fetched"), result);
  } catch (error) {
    console.error("Error in getProviderList:", error);
    return sendRsp(res, 500, req.trans("fetch_failed"), {}, error);
  }
};

export const getProviderCategoriesById = async (req, res) => {
  try {
    const page = parseInt(req.query.page, 10) || 1;
    const limit = parseInt(req.query.limit, 10) || 10;

    const result = await courseService.getProviderCategoriesById(req, {
      page,
      limit,
    });

    const response = responseHandler(
      result,
      result.total,
      page,
      result.totalPages,
    );
    response.category = response.data;
    delete response.data;

    return sendRsp(res, 200, req.trans("data_fetched"), response);
  } catch (error) {
    if (error.statusCode) {
      return sendRsp(res, error.statusCode, error.message);
    }
    return sendRsp(res, 500, req.trans("something_went_wrong"), {}, error);
  }
};

export const getChannelList = async (req, res) => {
  try {
    const page = parseInt(req.query.page, 10) || 1;
    const limit = parseInt(req.query.limit, 10) || 3;
    const insidePage = parseInt(req.query.inside_page, 10) || 1;
    const insideLimit = parseInt(req.query.inside_limit, 10) || 10;

    const result = await courseService.getChannelList(req, {
      page,
      limit,
      insidePage,
      insideLimit,
    });

    return sendRsp(res, 200, req.trans("data_fetched"), result);
  } catch (error) {
    console.error("Error in getChannelList:", error);
    return sendRsp(res, 500, req.trans("fetch_failed"), {}, error);
  }
};

export const getChannelCategoriesById = async (req, res) => {
  try {
    const page = parseInt(req.query.page, 10) || 1;
    const limit = parseInt(req.query.limit, 10) || 10;

    const result = await courseService.getChannelCategoriesById(req, {
      page,
      limit,
    });

    const response = responseHandler(
      result,
      result.total,
      page,
      result.totalPages,
    );
    response.category = response.data;
    delete response.data;

    return sendRsp(res, 200, req.trans("data_fetched"), response);
  } catch (error) {
    if (error.statusCode) {
      return sendRsp(res, error.statusCode, error.message);
    }
    return sendRsp(res, 500, req.trans("something_went_wrong"), {}, error);
  }
};

export const getCoursesCount = async (req, res) => {
  try {
    const result = await courseService.getCoursesCount();

    return sendRsp(res, 200, req.trans("master_details_fetched"), {
      data: result,
    });
  } catch (error) {
    console.error("Error in getCoursesCount:", error);
    return sendRsp(res, 500, req.trans("fetch_failed"), {}, error);
  }
};

export const upsertBookmark = async (req, res) => {
  try {
    const result = await courseService.upsertBookmark(req);

    return sendRsp(res, 200, req.trans("Bookmark added"), result);
  } catch (error) {
    console.error("Error in upsertBookmark:", error);
    return sendRsp(res, 500, req.trans("fetch_failed"), {}, error);
  }
};

export const getWatchLaterData = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;

    const result = await courseService.getWatchLaterData(req, { page, limit });

    const response = {
      statusCode: 200,
      message: "Watch later fetched successfully",
      status: "success",
      response: result,
      error: false,
    };

    return res.status(200).json(response);
  } catch (error) {
    console.error("Error in getWatchLaterData:", error);
    return res.status(500).json({
      statusCode: 500,
      message: "Failed to fetch watch later list",
      status: "error",
      error: true,
      response: {},
    });
  }
};

export const saveHomeData = async (req, res) => {
  try {
    const page = parseInt(req.query.page, 10) || 1;
    const limit = parseInt(req.query.limit, 10) || 3;
    const insidePage = parseInt(req.query.inside_page, 10) || 1;
    const insideLimit = parseInt(req.query.inside_limit, 10) || 10;

    // Save/update home config
    let homeSettings = await HomepageConfig.findOne();

    if (homeSettings) {
      homeSettings.limit = limit;
      homeSettings.inside_limit = insideLimit;
      await homeSettings.save();
    } else {
      homeSettings = await HomepageConfig.create({
        limit,
        inside_limit: insideLimit,
      });
    }

    // Get fresh home data
    const result = await courseService.getStreamCollectionsWithCourses(req, {
      page,
      limit,
      insidePage,
      insideLimit,
    });

    // Save to cache
    await HomepageResponse.findOneAndUpdate({ _id: "singleton" }, result, {
      upsert: true,
      new: true,
    });

    return sendRsp(res, 200, "Home page response saved successfully", {
      limit: homeSettings.limit,
      inside_limit: homeSettings.inside_limit,
    });
  } catch (error) {
    console.error("Error in saveHomeData:", error);
    return sendRsp(res, 500, req.trans("fetch_failed"), {}, error);
  }
};

export const getHomeConfigData = async (req, res) => {
  try {
    const homeSettings = await HomepageConfig.findOne();

    if (!homeSettings) {
      return sendRsp(res, 404, "Home configuration not found", {
        limit: 3,
        inside_limit: 10,
      });
    }

    return sendRsp(res, 200, "Home configuration fetched successfully", {
      limit: homeSettings.limit,
      inside_limit: homeSettings.inside_limit,
    });
  } catch (error) {
    console.error("Error in getHomeConfigData:", error);
    return sendRsp(res, 500, "Failed to fetch home configuration", {}, error);
  }
};

export const refreshHomeCache = async (req, res) => {
  try {
    const page = parseInt(req.query.page, 10) || 1;
    const limit = parseInt(req.query.limit, 10) || 3;
    const insidePage = parseInt(req.query.inside_page, 10) || 1;
    const insideLimit = parseInt(req.query.inside_limit, 10) || 10;

    const result = await courseService.getStreamCollectionsWithCourses(req, {
      page,
      limit,
      insidePage,
      insideLimit,
    });

    await HomepageResponse.findOneAndUpdate({ _id: "singleton" }, result, {
      upsert: true,
      new: true,
    });

    return sendRsp(res, 200, req.trans("cache_refreshed"), result);
  } catch (error) {
    console.error("Error in refreshHomeCache:", error);
    return sendRsp(res, 500, req.trans("something_went_wrong"), {}, error);
  }
};
