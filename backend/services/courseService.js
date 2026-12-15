// services/courseService.js
import mongoose from "mongoose";
import StreamCollection from "../models/StreamCollection.js";
import Course from "../models/Course.js";
import Class from "../models/Class.js";
import Subject from "../models/Subject.js";
import Chapter from "../models/Chapter.js";
import ShoSeriesSeasons from "../models/ShoSeriesSeasons.js";
import MasterDetail from "../models/MasterDetail.js";
import ShoSeriesEpisode from "../models/ShoSeriesEpisode.js";
import Bookmark from "../models/Bookmark.js";
import Studio from "../models/Studio.js";
import Channel from "../models/Channel.js";
import UserSubscriptionTransaction from "../models/UserSubscriptionTransaction.js";
import { responseHandler } from "../lib/response.js";
import jwt from "jsonwebtoken";
import config from "../config/environment.js";
import { applyPartnerBadges } from "./partnerBadgeService.js";

const ObjectId = mongoose.Types.ObjectId;

const SORT = { ASC: 1, DESC: -1 };
const IS_BOOLEAN = { TRUE: true, FALSE: false };
const IS_BOOLEAN_NUM = { TRUE: 1, FALSE: 0 };
const MEDIA_STATUS = { PUBLISHED: 1 };
const STREAMING_STATUS = { PUBLISHED: 1 };

const resolveMonetization = (...values) => {
  for (const value of values) {
    if (typeof value === "number" && !Number.isNaN(value)) {
      return value;
    }
  }
  return undefined;
};
const resolveSeriesMonetization = (master, video) =>
  resolveMonetization(master?.monetization, video?.monetization) ?? 8;

// Listings never carry a locked video's URLs; players get them from /videos/details, which checks access.
const withoutPlaybackUrls = (video) => ({
  ...video,
  hls_playlist_url: null,
  hls_url: null,
  video_url: null,
  url: null,
  stream_url: null,
});

const escapeRegex = (value) =>
  String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const getUserFromToken = (req) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return null;
    }
    const token = authHeader.split(" ")[1];
    const decoded = jwt.verify(token, config.jwt.secret);
    return { _id: decoded.id || decoded._id };
  } catch (error) {
    console.error("Error extracting user from token:", error.message);
    return null;
  }
};

export const getStreamCollectionsWithCourses = async (req, options = {}) => {
  const { page = 1, limit = 10, insidePage = 1, insideLimit = 12 } = options;
  const skip = limit * (page - 1);
  const insideSkip = insideLimit * (insidePage - 1);
  const sort = { order: SORT.ASC };

  const queryObj = {
    is_archived: IS_BOOLEAN.FALSE,
    is_active: IS_BOOLEAN.TRUE,
  };

  const streamCollections = await StreamCollection.find(queryObj)
    .select("_id title order profile_picture type row_count")
    .sort(sort)
    .skip(skip)
    .limit(limit)
    .lean();

  const totalDocuments = await StreamCollection.countDocuments(queryObj);
  const totalPages = Math.ceil(totalDocuments / limit);

  const streamDetails = await Promise.all(
    streamCollections.map(async (stream) => {
      const courses = await Course.find({
        streamcollection_ids: stream._id,
        is_archived: IS_BOOLEAN.FALSE,
        is_active: IS_BOOLEAN.TRUE,
      })
        .select("_id title order profile_picture")
        .sort({ order: 1 })
        .lean();

      const courseIds = courses.map((c) => c._id);
      const courseIdSet = new Set(courseIds.map(String));

      const chapters = courseIds.length
        ? await Chapter.find({
            course_ids: { $in: courseIds },
            is_archived: IS_BOOLEAN.FALSE,
            is_active: IS_BOOLEAN.TRUE,
          })
            .select("_id course_ids class_ids subject_ids title")
            .sort({ _id: 1 })
            .lean()
        : [];

      const chaptersByCourse = new Map();
      for (const ch of chapters) {
        for (const cId of ch.course_ids || []) {
          const key = String(cId);
          if (!courseIdSet.has(key)) continue;
          if (!chaptersByCourse.has(key)) chaptersByCourse.set(key, []);
          chaptersByCourse.get(key).push(ch);
        }
      }

      const firstClassIds = [];
      const firstSubjectIds = [];
      for (const list of chaptersByCourse.values()) {
        const first = list[0];
        if (first?.class_ids?.length) firstClassIds.push(first.class_ids[0]);
        if (first?.subject_ids?.length)
          firstSubjectIds.push(first.subject_ids[0]);
      }

      const [classDocs, subjectDocs] = await Promise.all([
        firstClassIds.length
          ? Class.find({ _id: { $in: firstClassIds } })
              .select("title order")
              .lean()
          : [],
        firstSubjectIds.length
          ? Subject.find({ _id: { $in: firstSubjectIds } })
              .select("title order")
              .lean()
          : [],
      ]);
      const classById = new Map(classDocs.map((d) => [String(d._id), d]));
      const subjectById = new Map(subjectDocs.map((d) => [String(d._id), d]));

      const allChapterIds = chapters.map((ch) => ch._id);
      const seriesMasterDetails = allChapterIds.length
        ? await MasterDetail.find({
            chapter: { $in: allChapterIds },
            sho_type: 2,
            is_active: 1,
            is_archived: 0,
            is_published: 1,
          })
            .select("_id chapter")
            .lean()
        : [];

      const seriesIds = seriesMasterDetails.map((s) => s._id);
      const episodeCountByMaster = new Map();
      if (seriesIds.length) {
        const grouped = await ShoSeriesEpisode.aggregate([
          {
            $match: {
              master_details_id: { $in: seriesIds },
              is_active: true,
              is_archived: false,
              is_published: true,
            },
          },
          { $group: { _id: "$master_details_id", n: { $sum: 1 } } },
        ]);
        for (const g of grouped) {
          episodeCountByMaster.set(String(g._id), g.n);
        }
      }
      const mastersByChapter = new Map();
      for (const md of seriesMasterDetails) {
        const key = String(md.chapter);
        if (!mastersByChapter.has(key)) mastersByChapter.set(key, []);
        mastersByChapter.get(key).push(md._id);
      }

      let totalVideosInStream = 0;

      const enrichedCourses = courses.map((course) => {
        const courseChapters = chaptersByCourse.get(String(course._id)) || [];

        let class_details = null;
        let subjectTitle = null;
        let videoCount = 0;

        if (courseChapters.length > 0) {
          const firstChapter = courseChapters[0];

          if (firstChapter.class_ids && firstChapter.class_ids.length > 0) {
            const classData = classById.get(String(firstChapter.class_ids[0]));
            if (classData) {
              class_details = {
                _id: classData._id,
                title: classData.title,
                order: classData.order,
              };
            }
          }

          if (firstChapter.subject_ids && firstChapter.subject_ids.length > 0) {
            const subjectData = subjectById.get(
              String(firstChapter.subject_ids[0]),
            );
            if (subjectData) {
              subjectTitle = {
                _id: subjectData._id,
                title: subjectData.title,
                order: subjectData.order,
              };
            }
          }

          for (const ch of courseChapters) {
            for (const mdId of mastersByChapter.get(String(ch._id)) || []) {
              videoCount += episodeCountByMaster.get(String(mdId)) || 0;
            }
          }
        }

        totalVideosInStream += videoCount;

        return {
          ...course,
          class_details,
          subjectTitle,
          video_count: videoCount,
          episode_count: videoCount,
        };
      });

      const totalCourses = enrichedCourses.length;
      const paginatedCourses = enrichedCourses.slice(
        insideSkip,
        insideSkip + insideLimit,
      );
      const masterPages = Math.ceil(totalCourses / insideLimit);

      return {
        _id: stream._id,
        title: stream.title,
        order: stream.order,
        profile_picture: stream.profile_picture,
        type: stream.type || 1,
        row_count: stream.row_count || 1,
        data: paginatedCourses,
        count: paginatedCourses.length,
        total: totalCourses,
        totalVideos: totalVideosInStream,
        recordsPerPage: insideLimit,
        currentPage: insidePage,
        totalPages: masterPages,
        previous: insidePage > 1 ? insidePage - 1 : null,
        next: insidePage < masterPages ? insidePage + 1 : null,
      };
    }),
  );

  return responseHandler(streamDetails, totalDocuments, page, totalPages);
};

export const getStreamCollectionById = async (id, req, options = {}) => {
  const { page = 1, limit = 10 } = options;
  const skip = limit * (page - 1);
  const sort = { rank: SORT.ASC };

  const streamCollection = await StreamCollection.findOne({
    _id: id,
    is_active: true,
    is_archived: false,
  }).lean();

  if (!streamCollection) return null;

  const queryObj = {
    streamcollection_ids: id,
    is_archived: IS_BOOLEAN.FALSE,
    is_active: IS_BOOLEAN.TRUE,
  };

  const courseDetails = await Course.find(queryObj)
    .sort(sort)
    .skip(skip)
    .limit(limit)
    .lean();

  const courseCount = await Course.countDocuments(queryObj);
  const coursePages = Math.ceil(courseCount / limit);

  return {
    ...streamCollection,
    data: courseDetails,
    total: courseCount,
    recordsPerPage: courseDetails.length,
    currentPage: page,
    totalPages: coursePages,
    previous: page > 1 ? page - 1 : null,
    next: page < coursePages ? page + 1 : null,
  };
};

export const getAllCourses = async (options = {}) => {
  const { page = 1, limit = 20, search = "" } = options;
  const skip = limit * (page - 1);
  const sort = { order: SORT.ASC };

  let query = { is_archived: false, is_active: true };
  if (search) {
    query.title = { $regex: search, $options: "i" };
  }

  const courses = await Course.find(query)
    .select("title slug order profile_picture streamcollection_ids")
    .sort(sort)
    .skip(skip)
    .limit(limit)
    .lean();

  const total = await Course.countDocuments(query);
  const totalPages = Math.ceil(total / limit);

  return responseHandler(courses, total, page, totalPages);
};

export const getCourseById = async (id, req) => {
  const course = await Course.findOne({
    _id: id,
    is_archived: false,
    is_active: true,
  })
    .populate("streamcollection_ids", "title")
    .lean();

  if (!course) return null;

  return course;
};

export const getVideoCountByCourseId = async (courseId) => {
  try {
    const chapters = await Chapter.find({
      course_ids: new ObjectId(courseId),
      is_archived: IS_BOOLEAN.FALSE,
      is_active: IS_BOOLEAN.TRUE,
    }).select("_id");

    const chapterIds = chapters.map((ch) => ch._id);

    if (chapterIds.length === 0) return 0;

    const seriesMasterDetails = await MasterDetail.find({
      chapter: { $in: chapterIds },
      sho_type: 2,
      is_active: 1,
      is_archived: 0,
      is_published: 1,
    }).select("_id");

    const seriesIds = seriesMasterDetails.map((s) => s._id);

    if (seriesIds.length === 0) return 0;

    const count = await ShoSeriesEpisode.countDocuments({
      master_details_id: { $in: seriesIds },
      is_active: true,
      is_archived: false,
      is_published: true,
    });

    return count;
  } catch (error) {
    console.error("Error counting videos:", error);
    return 0;
  }
};

export const getSubjectList = async (req, options = {}) => {
  const { page = 1, limit = 3, insidePage = 1, insideLimit = 10 } = options;
  const skip = limit * (page - 1);
  const sort = { order: SORT.ASC };
  const insideSkip = insideLimit * (insidePage - 1);

  const { courseId, classId } = req.query;

  const queryObj = {
    course_ids: new ObjectId(courseId),
    is_archived: IS_BOOLEAN.FALSE,
    is_active: IS_BOOLEAN.TRUE,
  };

  if (classId) queryObj.class_ids = new ObjectId(classId);

  const subjectList = await Subject.find(queryObj)
    .select("title slug order course_ids class_ids")
    .sort(sort)
    .skip(skip)
    .limit(limit)
    .lean();

  const subjectCount = await Subject.countDocuments(queryObj);
  const totalPages = Math.ceil(subjectCount / limit);

  return responseHandler(subjectList, subjectCount, page, totalPages);
};

export const getAllChapterList = async (req) => {
  const sort = { created_at: SORT.DESC };
  const { subjectId, courseId, classId } = req.query;

  const query = {
    course_ids: new ObjectId(courseId),
    class_ids: new ObjectId(classId),
    is_archived: IS_BOOLEAN.FALSE,
    is_active: IS_BOOLEAN.TRUE,
  };

  if (subjectId) query.subject_ids = new ObjectId(subjectId);
  if (req.query.title) {
    query.title = { $regex: req.query.title, $options: "i" };
  }

  const chapterList = await Chapter.find(query)
    .select("title slug order course_ids class_ids subject_ids")
    .sort(sort)
    .lean();

  return { chapterList };
};

export const searchVideos = async (req, options = {}) => {
  const { page = 1, limit = 20 } = options;
  const skip = (page - 1) * limit;
  const term = String(req.query.q || req.query.search || "").trim();

  if (!term) {
    return responseHandler([], 0, page, 1);
  }

  const searchRegex = new RegExp(escapeRegex(term), "i");
  const asObjectId = (value) =>
    value && mongoose.Types.ObjectId.isValid(value)
      ? new ObjectId(value)
      : null;
  const uniqueIds = (values = []) =>
    [...new Set(values.map((value) => String(value)).filter(Boolean))].map(
      (value) => new ObjectId(value),
    );

  const courseId = asObjectId(req.query.courseId);
  const classId = asObjectId(req.query.classId);
  const subjectId = asObjectId(req.query.subjectId);
  const chapterId = asObjectId(req.query.chapterId);
  const masterDetailsId = asObjectId(req.query.masterDetailsId);
  const seasonId = asObjectId(req.query.seasonId);

  const isActiveQuery = { $in: [true, 1] };
  const isArchivedQuery = { $in: [false, 0] };
  const isPublishedQuery = { $in: [true, 1] };

  const chapterQuery = {
    is_archived: isArchivedQuery,
    is_active: isActiveQuery,
    is_published: isPublishedQuery,
    $or: [{ title: searchRegex }, { slug: searchRegex }],
  };
  const subjectQuery = {
    is_archived: isArchivedQuery,
    is_active: isActiveQuery,
    is_published: isPublishedQuery,
    $or: [{ title: searchRegex }, { slug: searchRegex }],
  };
  const seasonQuery = {
    is_archived: isArchivedQuery,
    is_active: isActiveQuery,
    is_published: isPublishedQuery,
    $or: [{ title: searchRegex }],
  };
  const masterQuery = {
    is_active: isActiveQuery,
    is_archived: isArchivedQuery,
    is_published: isPublishedQuery,
    $or: [
      { title: searchRegex },
      { slug: searchRegex },
      { description: searchRegex },
    ],
  };

  if (courseId) {
    chapterQuery.course_ids = courseId;
    subjectQuery.course_ids = courseId;
    masterQuery.course = courseId;
  }
  if (classId) {
    chapterQuery.class_ids = classId;
    subjectQuery.class_ids = classId;
    masterQuery.classes = classId;
  }
  if (subjectId) {
    chapterQuery.subject_ids = subjectId;
    masterQuery.subject = subjectId;
  }
  if (chapterId) {
    chapterQuery._id = chapterId;
    masterQuery.chapter = chapterId;
  }
  if (masterDetailsId) {
    masterQuery._id = masterDetailsId;
  }
  if (seasonId) {
    seasonQuery._id = seasonId;
  }

  const [matchedChapters, matchedSubjects, matchedSeasons] = await Promise.all([
    Chapter.find(chapterQuery).select("_id").lean(),
    Subject.find(subjectQuery).select("_id").lean(),
    ShoSeriesSeasons.find(seasonQuery).select("_id").lean(),
  ]);

  const chapterIds = uniqueIds(matchedChapters.map((item) => item._id));
  const subjectIds = uniqueIds(matchedSubjects.map((item) => item._id));
  const seasonIds = uniqueIds(matchedSeasons.map((item) => item._id));

  if (chapterIds.length > 0) {
    masterQuery.$or.push({ chapter: { $in: chapterIds } });
  }
  if (subjectIds.length > 0) {
    masterQuery.$or.push({ subject: { $in: subjectIds } });
  }

  const matchedMasters = await MasterDetail.find(masterQuery)
    .select(
      "_id title slug description chapter subject course classes monetization created_at thumbnail_image new_thumbnail_images thumbnail_list studio_name studio_slug",
    )
    .lean();

  const masterIds = uniqueIds(matchedMasters.map((item) => item._id));

  const episodeBaseQuery = {
    is_active: isActiveQuery,
    is_archived: isArchivedQuery,
    is_published: isPublishedQuery,
  };

  if (masterDetailsId) {
    episodeBaseQuery.master_details_id = masterDetailsId;
  }
  if (seasonId) {
    episodeBaseQuery.season_id = seasonId;
  }

  const directEpisodeQuery = {
    ...episodeBaseQuery,
    $or: [
      { title: searchRegex },
      { slug: searchRegex },
      { description: searchRegex },
    ],
  };

  const masterEpisodeQuery = {
    ...episodeBaseQuery,
  };

  if (masterIds.length > 0) {
    masterEpisodeQuery.master_details_id = { $in: masterIds };
  }

  // Every match is only ranked; full documents are read for the returned page alone.
  const episodeSortFields = "_id title episode_index created_at";
  const episodeFields =
    "_id title slug description video_duration hls_playlist_url video_url thumbnail_image thumbnail_images new_thumbnail_images thumbnail_list episode_index monetization master_details_id season_id created_at order rank";

  const directEpisodesPromise = ShoSeriesEpisode.find(directEpisodeQuery)
    .select(episodeSortFields)
    .sort({ episode_index: 1, created_at: -1, title: 1 })
    .limit(5000)
    .lean();

  const masterEpisodesPromise =
    masterIds.length > 0
      ? ShoSeriesEpisode.find(masterEpisodeQuery)
          .select(episodeSortFields)
          .sort({ episode_index: 1, created_at: -1, title: 1 })
          .limit(5000)
          .lean()
      : Promise.resolve([]);

  const [directEpisodes, masterEpisodes] = await Promise.all([
    directEpisodesPromise,
    masterEpisodesPromise,
  ]);

  const mergedEpisodes = new Map();
  for (const video of [...directEpisodes, ...masterEpisodes]) {
    if (!video?._id) continue;
    mergedEpisodes.set(String(video._id), video);
  }

  const episodes = Array.from(mergedEpisodes.values()).sort((a, b) => {
    const aDate = new Date(a.created_at || 0).getTime();
    const bDate = new Date(b.created_at || 0).getTime();
    if (aDate !== bDate) return bDate - aDate;
    const aIndex = a.episode_index ?? 0;
    const bIndex = b.episode_index ?? 0;
    if (aIndex !== bIndex) return aIndex - bIndex;
    return String(a.title || "").localeCompare(String(b.title || ""));
  });

  const total = episodes.length;
  if (!total) {
    return responseHandler([], 0, page, 1);
  }

  const pageIds = episodes.slice(skip, skip + limit).map((item) => item._id);
  const pageDocs = pageIds.length
    ? await ShoSeriesEpisode.find({ _id: { $in: pageIds } })
        .select(episodeFields)
        .lean()
    : [];
  const pageDocMap = new Map(pageDocs.map((item) => [String(item._id), item]));
  const pagedEpisodes = pageIds
    .map((id) => pageDocMap.get(String(id)))
    .filter(Boolean);

  const pageMasterIds = uniqueIds(
    pagedEpisodes.map((item) => item.master_details_id).filter(Boolean),
  );
  const pageSeasonIds = uniqueIds(
    pagedEpisodes.map((item) => item.season_id).filter(Boolean),
  );

  const [pageMasters, pageSeasons] = await Promise.all([
    pageMasterIds.length
      ? MasterDetail.find({ _id: { $in: pageMasterIds } })
          .select(
            "_id title slug chapter subject monetization thumbnail_image new_thumbnail_images thumbnail_list studio_name studio_slug created_at",
          )
          .lean()
      : [],
    pageSeasonIds.length
      ? ShoSeriesSeasons.find({ _id: { $in: pageSeasonIds } })
          .select("_id title season")
          .lean()
      : [],
  ]);

  // Chapters and subjects of the series actually on this page. An episode found by its own
  // title belongs to a series the term never matched; without its chapter, clients fetched
  // /videos/details once per result.
  const pageChapterKeys = [
    ...new Set(
      pageMasters.map((item) => item.chapter).filter(Boolean).map(String),
    ),
  ];
  const pageSubjectIds = uniqueIds(
    pageMasters.map((item) => item.subject).filter(Boolean),
  );
  const [pageChapters, pageSubjects, previewIdLists] = await Promise.all([
    pageChapterKeys.length
      ? Chapter.find({ _id: { $in: uniqueIds(pageChapterKeys) } })
          .select("_id title slug")
          .lean()
      : [],
    pageSubjectIds.length
      ? Subject.find({ _id: { $in: pageSubjectIds } })
          .select("_id title slug")
          .lean()
      : [],
    // Same preview rule as the chapter listing and /videos/details.
    Promise.all(
      pageChapterKeys.map((chapterId) => getChapterPreviewVideoIds(chapterId)),
    ),
  ]);
  const previewIds = new Set(previewIdLists.flatMap((ids) => [...ids]));

  const masterMap = new Map(
    pageMasters.map((item) => [String(item._id), item]),
  );
  const chapterMap = new Map(
    pageChapters.map((item) => [String(item._id), item]),
  );
  const subjectMap = new Map(
    pageSubjects.map((item) => [String(item._id), item]),
  );
  const seasonMap = new Map(
    pageSeasons.map((item) => [String(item._id), item]),
  );

  const data = pagedEpisodes.map((video) => {
    const master = masterMap.get(String(video.master_details_id)) || null;
    // Not set anywhere counts as paid, as in the chapter listing and /videos/details.
    const monetization =
      resolveMonetization(master?.monetization, video.monetization) ?? 8;
    const chapter = master?.chapter
      ? chapterMap.get(String(master.chapter)) || null
      : null;
    const subject = master?.subject
      ? subjectMap.get(String(master.subject)) || null
      : null;
    const season = video.season_id
      ? seasonMap.get(String(video.season_id)) || null
      : null;

    return {
      _id: video._id,
      id: video._id,
      title: video.title || master?.title || "Untitled Video",
      slug: video.slug || master?.slug || "",
      description: video.description || master?.description || "",
      video_duration: video.video_duration || "0",
      hls_playlist_url: video.hls_playlist_url || null,
      video_url: video.video_url || null,
      url: video.hls_playlist_url || video.video_url || null,
      stream_url: video.hls_playlist_url || video.video_url || null,
      thumbnail_image: video.thumbnail_image || master?.thumbnail_image || null,
      new_thumbnail_images:
        video.new_thumbnail_images || master?.new_thumbnail_images || null,
      thumbnail_list: video.thumbnail_list || master?.thumbnail_list || [],
      episode_index: video.episode_index || 0,
      order: video.order || 0,
      rank: video.rank || "",
      monetization,
      is_free_preview:
        monetization === 5 ||
        (monetization === 8 && previewIds.has(String(video._id))),
      master_details_id: master?._id || video.master_details_id || null,
      series: master
        ? {
            _id: master._id,
            title: master.title,
            slug: master.slug,
          }
        : null,
      chapter: chapter
        ? {
            _id: chapter._id,
            title: chapter.title,
            slug: chapter.slug,
          }
        : null,
      subject: subject
        ? {
            _id: subject._id,
            title: subject.title,
            slug: subject.slug,
          }
        : null,
      season: season
        ? {
            _id: season._id,
            title: season.title,
            season: season.season,
          }
        : null,
      studio_name: master?.studio_name || null,
      studio_slug: master?.studio_slug || null,
    };
  });

  return responseHandler(
    // No user here: every paid video, previews included, gets its URL from /videos/details.
    data.map((video) =>
      video.monetization === 8 ? withoutPlaybackUrls(video) : video,
    ),
    total,
    page,
    Math.max(1, Math.ceil(total / limit)),
  );
};

export const getClassList = async (req, options = {}) => {
  const { page = 1, limit = 3 } = options;
  const skip = limit * (page - 1);
  const sort = { order: SORT.ASC };

  const { courseId } = req.query;

  const queryObj = {
    course_ids: new ObjectId(courseId),
    is_archived: IS_BOOLEAN.FALSE,
    is_active: IS_BOOLEAN.TRUE,
  };

  const classList = await Class.find(queryObj)
    .select("title slug order course_ids")
    .sort(sort)
    .skip(skip)
    .limit(limit)
    .lean();

  const classCount = await Class.countDocuments(queryObj);
  const totalPages = Math.ceil(classCount / limit);

  return responseHandler(classList, classCount, page, totalPages);
};

export const getStudioList = async (req, options = {}) => {
  const { page = 1, limit = 3, insidePage = 1, insideLimit = 10 } = options;
  const skip = limit * (page - 1);
  const insideSkip = insideLimit * (insidePage - 1);
  const sort = { created_at: SORT.ASC };

  const { subjectId, chapterId, classId } = req.query;

  const queryObj = {
    subject: new ObjectId(subjectId),
    is_archived: IS_BOOLEAN_NUM.FALSE,
    is_active: IS_BOOLEAN_NUM.TRUE,
    is_published: STREAMING_STATUS.PUBLISHED,
  };
  if (chapterId) queryObj.chapter = new ObjectId(chapterId);
  if (classId) queryObj.classes = new ObjectId(classId);

  const StudiosWithDetails = await MasterDetail.aggregate([
    { $match: queryObj },
    {
      $group: {
        _id: "$Studio",
      },
    },
    {
      $lookup: {
        from: "Studios",
        localField: "_id",
        foreignField: "_id",
        as: "StudioInfo",
      },
    },
    {
      $project: {
        _id: 1,
        title: { $arrayElemAt: ["$StudioInfo.name", 0] },
        is_active: { $arrayElemAt: ["$StudioInfo.is_active", 0] },
        is_archived: { $arrayElemAt: ["$StudioInfo.is_archived", 0] },
      },
    },
    { $match: { is_active: true, is_archived: false } },
    { $sort: sort },
    { $skip: skip },
    { $limit: limit },
  ]);

  const totalDocuments = StudiosWithDetails.length;
  const totalPages = Math.ceil(totalDocuments / limit);

  const StudioDetails = await Promise.all(
    StudiosWithDetails.map(async (Studio) => {
      const masterDetails = await MasterDetail.find({
        Studio: Studio._id,
        ...queryObj,
      })
        .skip(insideSkip)
        .limit(insideLimit)
        .lean();

      const masterCount = await MasterDetail.countDocuments({
        Studio: Studio._id,
        ...queryObj,
      });
      const masterPages = Math.ceil(masterCount / insideLimit);

      return {
        ...Studio,
        type: 1,
        row_count: 1,
        data: masterDetails,
        count: masterCount,
        total: masterCount,
        recordsPerPage: insideLimit,
        currentPage: insidePage,
        totalPages: masterPages,
        previous: insidePage > 1 ? insidePage - 1 : null,
        next: insidePage < masterPages ? insidePage + 1 : null,
      };
    }),
  );

  return responseHandler(StudioDetails, totalDocuments, page, totalPages);
};

export const getStudioCategoriesById = async (req, options = {}) => {
  const { page = 1, limit = 10 } = options;
  const skip = limit * (page - 1);
  const sort = { rank: SORT.ASC };

  const { subjectId, chapterId, classId } = req.query;

  const queryObj = {
    Studio: new ObjectId(req.params.id),
    subject: new ObjectId(subjectId),
    is_archived: IS_BOOLEAN_NUM.FALSE,
    is_active: IS_BOOLEAN_NUM.TRUE,
    is_published: STREAMING_STATUS.PUBLISHED,
  };
  if (chapterId) queryObj.chapter = new ObjectId(chapterId);
  if (classId) queryObj.classes = new ObjectId(classId);

  const masterDetails = await MasterDetail.find(queryObj)
    .sort(sort)
    .skip(skip)
    .limit(limit)
    .lean();

  const masterCount = await MasterDetail.countDocuments(queryObj);
  const masterPages = Math.ceil(masterCount / limit);

  const StudioDetails = await MasterDetail.aggregate([
    { $match: queryObj },
    {
      $group: {
        _id: "$Studio",
      },
    },
    {
      $lookup: {
        from: "Studios",
        localField: "_id",
        foreignField: "_id",
        as: "result",
      },
    },
    {
      $project: {
        _id: { $arrayElemAt: ["$result._id", 0] },
        title: { $arrayElemAt: ["$result.name", 0] },
      },
    },
  ]);

  const result = {
    ...StudioDetails[0],
    data: masterDetails,
    total: masterCount,
    recordsPerPage: masterDetails.length,
    currentPage: page,
    totalPages: masterPages,
    previous: page > 1 ? page - 1 : null,
    next: page < masterPages ? page + 1 : null,
  };

  return result;
};

// The free preview is the first video of each provider (channel) in a chapter, in listing order.
const PREVIEW_TTL_MS = 60 * 1000;
const chapterPreviewCache = new Map();
export const getChapterPreviewVideoIds = async (chapterId) => {
  const key = String(chapterId);
  const cached = chapterPreviewCache.get(key);
  if (cached && cached.expires > Date.now()) return cached.ids;
  // Unfiltered and anonymous, so request filters cannot move the preview.
  const all = await getChannelList(
    { query: { chapterId: key }, headers: {} },
    {
      page: 1,
      limit: Number.MAX_SAFE_INTEGER,
      insideLimit: 1,
      previews: false,
      badges: false,
    },
  );
  const ids = new Set(
    all.data
      .map((channel) => channel.data[0]?._id)
      .filter(Boolean)
      .map(String),
  );
  if (chapterPreviewCache.size > 500) chapterPreviewCache.clear();
  chapterPreviewCache.set(key, { ids, expires: Date.now() + PREVIEW_TTL_MS });
  return ids;
};

export const getChannelList = async (req, options = {}) => {
  const {
    page = 1,
    limit = 1,
    insideLimit = 12,
    previews = true,
    badges = true,
  } = options;
  const skip = limit * (page - 1);
  const sort = { updated_at: SORT.ASC, _id: SORT.ASC };

  const { subjectId, chapterId, classId, courseId } = req.query;

  const currentUser = req.authUser || req.user || getUserFromToken(req);

  let isUserSubscribed = false;

  if (currentUser?._id) {
    try {
      const userIdStr = currentUser._id.toString();

      let activeSubscription = await UserSubscriptionTransaction.findOne({
        $or: [{ user_id: userIdStr }, { user_id: currentUser._id }],
        end_date: { $gte: new Date() },
      }).sort({ created_at: -1 });

      isUserSubscribed = !!activeSubscription;
    } catch (error) {
      console.error("Error checking subscription:", error);
    }
  }

  const queryObj = {
    chapter: new ObjectId(chapterId),
    is_archived: IS_BOOLEAN_NUM.FALSE,
    is_active: IS_BOOLEAN_NUM.TRUE,
    is_published: 1,
  };
  if (subjectId) queryObj.subject = new ObjectId(subjectId);
  if (classId) queryObj.classes = new ObjectId(classId);
  if (courseId) queryObj.course = new ObjectId(courseId);

  const allMasterDetails = await MasterDetail.find(queryObj).sort(sort).lean();

  // One query for every series' episodes and one for every studio name, not one per record.
  const listedMasters = allMasterDetails.filter((master) =>
    master.channels?.toString(),
  );
  const seriesIds = listedMasters
    .filter((master) => master.sho_type === 2)
    .map((master) => master._id);
  const channelIds = [
    ...new Set(listedMasters.map((master) => master.channels.toString())),
  ];

  const [episodes, studios] = await Promise.all([
    seriesIds.length
      ? ShoSeriesEpisode.find({
          master_details_id: { $in: seriesIds },
          is_active: true,
          is_archived: false,
          is_published: true,
        })
          .select({
            _id: 1,
            title: 1,
            video_duration: 1,
            hls_playlist_url: 1,
            thumbnail_list: 1,
            new_thumbnail_images: 1,
            description: 1,
            episode_index: 1,
            order: 1,
            rank: 1,
            monetization: 1,
            is_subscription: 1,
            slug: 1,
            status: 1,
            progress: 1,
            created_at: 1,
            updated_at: 1,
            master_details_id: 1,
            season_id: 1,
            studio_id: 1,
          })
          .sort({ episode_index: 1, order: 1, created_at: 1, _id: 1 })
          .lean()
      : [],
    channelIds.length
      ? Studio.find({ _id: { $in: channelIds } })
          .select({ name: 1 })
          .lean()
      : [],
  ]);

  const episodesByMaster = new Map();
  for (const episode of episodes) {
    const masterId = String(episode.master_details_id);
    if (!episodesByMaster.has(masterId)) episodesByMaster.set(masterId, []);
    episodesByMaster.get(masterId).push(episode);
  }
  const studioNames = new Map(
    studios.map((studio) => [String(studio._id), studio.name]),
  );

  const channelMap = new Map();
  // channelId -> every video id rated or watched under that partner in this chapter:
  // episode ids, single-video master ids, and series master ids (older ratings).
  const videoIdsByChannel = new Map();

  for (const master of allMasterDetails) {
    let videos;

    if (master.sho_type === 2) {
      videos = episodesByMaster.get(String(master._id)) || [];

      videos = videos.map((video) => ({
        ...video,
        episode_index: video.episode_index || video.order || 0,
        monetization: resolveSeriesMonetization(master, video),
        is_user_subscribed: isUserSubscribed,
        is_locked:
          resolveSeriesMonetization(master, video) === 8 && !isUserSubscribed,
        is_free_preview: resolveSeriesMonetization(master, video) === 5,
      }));
    } else {
      const monetization = resolveMonetization(master.monetization) ?? 8;
      videos = [
        {
          ...master,
          monetization,
          is_subscription: master.is_subscription !== false,
          is_user_subscribed: isUserSubscribed,
          is_locked: monetization === 8 && !isUserSubscribed,
          is_free_preview: monetization === 5,
          episode_index: master.order || 0,
        },
      ];
    }

    const channelId = master.channels?.toString();
    if (!channelId) continue;

    if (!channelMap.has(channelId)) {
      channelMap.set(channelId, {
        _id: channelId,
        title: studioNames.get(channelId) || "Unknown Channel",
        type: 1,
        row_count: 1,
        data: [],
        totalVideos: 0,
      });
    }

    const channel = channelMap.get(channelId);
    channel.data.push(...videos);
    channel.totalVideos += videos.length;

    if (!videoIdsByChannel.has(channelId)) videoIdsByChannel.set(channelId, []);
    videoIdsByChannel
      .get(channelId)
      .push(String(master._id), ...videos.map((video) => String(video._id)));
  }

  // Convert to array and sort videos within each channel
  let channels = Array.from(channelMap.values());

  channels = channels.map((channel) => ({
    ...channel,
    data: channel.data.sort((a, b) => {
      const getSortValue = (video) => {
        if (video.episode_index !== undefined && video.episode_index !== null)
          return video.episode_index;
        if (video.order !== undefined && video.order !== null)
          return video.order;
        if (video.rank) {
          const match = video.rank.match(/\d+/);
          if (match) return parseInt(match[0], 10);
        }
        if (video.created_at) return new Date(video.created_at).getTime();
        return 0;
      };
      const valA = getSortValue(a);
      const valB = getSortValue(b);
      return valA - valB;
    }),
  }));

  if (badges) {
    // Ekluvya pinned first, then the Most Watched and Most Loved partners, then the
    // rest by NWT; each row also gets rating_avg, rating_count and badge flags
    // (see partnerBadgeService). Ranked before pagination so every page agrees.
    const cacheKey = [chapterId, courseId, classId, subjectId]
      .map((value) => value || "")
      .join("|");
    channels = await applyPartnerBadges(channels, videoIdsByChannel, cacheKey);
  } else {
    // Ekluvya first, then alphabetical.
    channels.sort((a, b) => {
      const aIsEkluvya = a.title.toLowerCase() === "ekluvya";
      const bIsEkluvya = b.title.toLowerCase() === "ekluvya";
      if (aIsEkluvya && !bIsEkluvya) return -1;
      if (!aIsEkluvya && bIsEkluvya) return 1;
      return a.title.localeCompare(b.title);
    });
  }

  // Apply pagination
  const totalChannels = channels.length;
  const totalChannelPages = Math.ceil(totalChannels / limit);
  const paginatedChannels = channels.slice(skip, skip + limit);

  // Signed-in callers get each provider's first video as a free preview.
  const previewIds =
    previews && currentUser?._id
      ? await getChapterPreviewVideoIds(chapterId)
      : new Set();

  const resultChannels = paginatedChannels.map((channel) => ({
    ...channel,
    totalPages: Math.ceil(channel.totalVideos / insideLimit),
    currentPage: 1,
    recordsPerPage: insideLimit,
    data: channel.data
      .slice(0, insideLimit)
      .map((video) =>
        previewIds.has(String(video._id))
          ? { ...video, is_locked: false, is_free_preview: true }
          : video,
      )
      .map((video) => (video.is_locked ? withoutPlaybackUrls(video) : video)),
  }));

  return responseHandler(
    resultChannels,
    totalChannels,
    page,
    totalChannelPages,
  );
};

export const getChannelCategoriesById = async (req, options = {}) => {
  const { page = 1, limit = 10 } = options;
  const skip = limit * (page - 1);
  const sort = { rank: SORT.ASC };

  const { subjectId, chapterId, classId, courseId } = req.query;

  const queryObj = {
    channels: new ObjectId(req.params.id),
    course: new ObjectId(courseId),
    is_archived: IS_BOOLEAN_NUM.FALSE,
    is_active: IS_BOOLEAN_NUM.TRUE,
    is_published: STREAMING_STATUS.PUBLISHED,
  };
  if (subjectId) queryObj.subject = new ObjectId(subjectId);
  if (chapterId) queryObj.chapter = new ObjectId(chapterId);
  if (classId) queryObj.classes = new ObjectId(classId);

  const masterDetails = await MasterDetail.find(queryObj)
    .select({
      _id: 1,
      title: 1,
      slug: 1,
      monetization: 1,
      is_subscription: 1,
      thumbnail_image: 1,
      thumbnail_images: 1,
      new_thumbnail_images: 1,
      thumbnail_list: 1,
      description: 1,
      sho_type: 1,
      studio_id: 1,
      studio_name: 1,
      studio_slug: 1,
      rank: 1,
    })
    .sort(sort)
    .skip(skip)
    .limit(limit)
    .lean();

  const masterCount = await MasterDetail.countDocuments(queryObj);
  const masterPages = Math.ceil(masterCount / limit);

  const channelDetails = await MasterDetail.aggregate([
    { $match: queryObj },
    {
      $group: {
        _id: "$channels",
      },
    },
    {
      $lookup: {
        from: "channels",
        localField: "_id",
        foreignField: "_id",
        as: "result",
      },
    },
    {
      $project: {
        _id: { $arrayElemAt: ["$result._id", 0] },
        title: { $arrayElemAt: ["$result.name", 0] },
      },
    },
  ]);

  const result = {
    ...channelDetails[0],
    data: masterDetails,
    total: masterCount,
    recordsPerPage: masterDetails.length,
    currentPage: page,
    totalPages: masterPages,
    previous: page > 1 ? page - 1 : null,
    next: page < masterPages ? page + 1 : null,
  };

  return result;
};

export const getCoursesCount = async () => {
  const streamIds = await StreamCollection.find(
    { is_active: true, is_archived: false },
    { title: 1, _id: 1 },
  ).lean();

  const streamIdsArray = streamIds.map((item) => item._id);

  const coursesCount = await Course.find(
    {
      streamcollection_ids: { $in: streamIdsArray },
      is_active: true,
      is_archived: false,
    },
    { _id: 1, title: 1, streamcollection_ids: 1 },
  ).lean();

  const streamCountMap = {};
  coursesCount.forEach((course) => {
    course.streamcollection_ids.forEach((streamId) => {
      streamCountMap[streamId] = (streamCountMap[streamId] || 0) + 1;
    });
  });

  const updatedStreamData = streamIds.map((stream) => ({
    ...stream,
    count: streamCountMap[stream._id] || 0,
  }));

  return updatedStreamData;
};

export const upsertBookmark = async (req) => {
  const { id, sho_type, season_id, episode_id, is_watch_later } = req.body;
  const user_id = req.authUser._id;

  let relatedData;
  const query = { user_id, sho_type };

  if (episode_id) query.episode_id = new ObjectId(episode_id);
  if (season_id) query.season_id = new ObjectId(season_id);
  if (!episode_id && !season_id) query.master_details_id = new ObjectId(id);

  if (sho_type === 1) {
    relatedData = await MasterDetail.findOne({ _id: id }).lean();
  } else if (sho_type === 2) {
    relatedData = await ShoSeriesEpisode.findOne({ _id: id }).lean();
    if (relatedData?.master_details_id) {
      const masterDetail = await MasterDetail.findOne({
        _id: relatedData.master_details_id,
      }).lean();
      if (masterDetail) {
        relatedData.seriesSlug = masterDetail.slug;
        relatedData.monetization = masterDetail.monetization;
        relatedData.is_subscription = masterDetail.is_subscription;
        relatedData.studio_name = masterDetail.studio_name;
        relatedData.thumbnail_image = masterDetail.thumbnail_image;
        relatedData.thumbnail_images = masterDetail.thumbnail_images;
        relatedData.title_image = masterDetail.title_image;
        relatedData.title_images = masterDetail.title_images;
        relatedData.archived_on = masterDetail.archived_on;
      }
    }
  }

  if (!relatedData) {
    throw new Error("Data not found");
  }

  if (is_watch_later === 0) {
    const deletedBookmark = await Bookmark.findOneAndDelete(query);
    if (deletedBookmark) {
      deletedBookmark.is_watch_later = is_watch_later;
      return deletedBookmark;
    }
    throw new Error("Bookmark not found");
  }

  const updatedBookmark = await Bookmark.findOneAndUpdate(
    query,
    {
      $set: {
        is_watch_later: 1,
        title: relatedData.title,
        slug: relatedData.slug,
        episode_index: sho_type === 2 ? relatedData.episode_index || "" : null,
        seriesSlug: sho_type === 2 ? relatedData.seriesSlug || "" : null,
        sho_id: relatedData.sho_id,
        thumbnail_image: relatedData.thumbnail_image,
        thumbnail_images: relatedData.thumbnail_images,
        new_thumbnail_images: relatedData.new_thumbnail_images,
        thumbnail_list: relatedData.thumbnail_list,
        is_active: relatedData.is_active,
        is_published: relatedData.is_published,
        monetization: relatedData.monetization,
        is_archived: relatedData.is_archived,
        archived_on: relatedData.archived_on,
        title_image: relatedData.title_image,
        title_images: relatedData.title_images,
        is_subscription: relatedData.is_subscription,
        studio_id: relatedData.studio_id,
        studio_name: relatedData.studio_name,
        studio_slug: relatedData.studio_slug,
        master_details_id: sho_type === 1 ? id : relatedData.master_details_id,
      },
    },
    { new: true, upsert: true },
  );

  return updatedBookmark;
};

export const getWatchLaterData = async (req, options = {}) => {
  const user_id = req.authUser._id;
  const { page = 1, limit = 10 } = options;
  const skip = (page - 1) * limit;

  const results = await Bookmark.find({
    user_id: new ObjectId(user_id),
    is_watch_later: 1,
  })
    .skip(skip)
    .limit(limit)
    .lean();

  const totalCount = await Bookmark.countDocuments({
    user_id: new ObjectId(user_id),
    is_watch_later: 1,
  });
  const totalPages = Math.ceil(totalCount / limit);

  return {
    data: results,
    nextPage: page < totalPages ? page + 1 : null,
    totalPages: totalPages,
    recordsPerPage: limit,
    total: totalCount,
    title: "My Watch List",
  };
};
