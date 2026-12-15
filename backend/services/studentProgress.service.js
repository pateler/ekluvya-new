// Read-only student progress for the teacher / parent / school admin dashboards.
// Callers decide WHICH students may be seen (services/studentLink.service.js,
// middleware/rbac.js); this file only reads their data.
//
// What the data can and cannot tell:
//   Watch rows (WatchDurationHistoryStudio) hold the latest saved playback position per
//   user / profile / video, and updated_at is when that video was last watched.
//   There is no log of individual viewing sessions, so there is no "time spent per day"
//   and no date-range filter (the same limit as services/courseUsageReport.service.js).
//   "Watch time" below is the sum of saved positions, the same figure the school
//   course-usage report calls recordedWatchedTime.
//
// Only names, class / section and school are returned about students: no phone or email.
import mongoose from "mongoose";
import MasterDetail from "../models/MasterDetail.js";
import Episode from "../models/ShoSeriesEpisode.js";
import User from "../models/User.js";
import Watch from "../models/WatchDurationHistoryStudio.js";
import { durationSeconds, formatSeconds } from "./courseUsageReport.service.js";
import { ROLE, roleFilter } from "../lib/roles.js";

// A video counts as completed once 90% of it has been watched.
export const COMPLETION_RATIO = 0.9;
export const TIME_MEANING =
  "Watch time is the sum of saved playback positions per video; replays and time per day are not recorded.";
const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;
const MAX_RECENT = 50;
const STUDENT_FIELDS =
  "first_name last_name class section school_code school_name profile_picture last_login lastLogin";

const fail = (message, statusCode = 422) => {
  throw Object.assign(new Error(message), { statusCode });
};

const positiveInt = (value, fallback, name, max) => {
  if (value === undefined || value === null || value === "") return fallback;
  if (!/^\d+$/.test(String(value)) || Number(value) < 1) fail(`${name} must be a positive integer`);
  return Math.min(Number(value), max ?? Number.MAX_SAFE_INTEGER);
};

const cleanText = (value) => {
  if (value === undefined || value === null) return null;
  const text = String(value).trim();
  return text === "" ? null : text.slice(0, 100);
};

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const toObjectIds = (ids) =>
  [...new Set((ids || []).map(String))]
    .filter((id) => /^[a-f\d]{24}$/i.test(id))
    .map((id) => new mongoose.Types.ObjectId(id));

const percent = (part, whole) => (whole > 0 ? Math.min(100, Math.round((part / whole) * 100)) : 0);

const studentBase = (user) => ({
  id: String(user._id),
  first_name: user.first_name ?? null,
  last_name: user.last_name ?? null,
  name: [user.first_name, user.last_name].filter(Boolean).join(" "),
  class: user.class ?? null,
  section: user.section ?? null,
  school_code: user.school_code ?? null,
  school_name: user.school_name ?? null,
  profile_picture: user.profile_picture ?? null,
  last_login: user.last_login ?? user.lastLogin ?? null,
});

// Student accounts that are not archived, among the given ids.
const activeStudentsQuery = (ids) => ({
  $and: [{ _id: { $in: ids } }, roleFilter(ROLE.STUDENT), { is_archived: { $nin: [1, true] } }],
});

// ---------------------------------------------------------------------------
// Watch data
// ---------------------------------------------------------------------------

// One row per (student, video): summed saved positions across profiles (as the
// school report does), the furthest position, and when it was last watched.
const watchRows = async (userIds) => {
  if (!userIds.length) return [];
  return Watch.aggregate([
    { $match: { user_id: { $in: userIds }, media_id: { $type: "objectId" } } },
    {
      $set: {
        seconds: { $convert: { input: "$watched_duration", to: "double", onError: 0, onNull: 0 } },
      },
    },
    { $match: { seconds: { $gt: 0, $lt: Number.MAX_VALUE } } },
    { $sort: { updated_at: -1 } },
    {
      $group: {
        _id: { user: "$user_id", media: "$media_id" },
        seconds: { $sum: "$seconds" },
        position: { $max: "$seconds" },
        last: { $max: "$updated_at" },
        row_duration: { $first: "$video_duration" },
        row_title: { $first: "$title" },
      },
    },
  ]).allowDiskUse(true);
};

// Catalog title, length and course for each watched video (Map keyed by media id).
// Series episodes take their course from the series.
const catalogFor = async (mediaIds) => {
  const catalog = new Map();
  if (!mediaIds.length) return catalog;

  const [masters, episodes] = await Promise.all([
    MasterDetail.collection
      .find({ _id: { $in: mediaIds } }, { projection: { title: 1, video_duration: 1, course: 1 } })
      .toArray(),
    Episode.find({ _id: { $in: mediaIds } }).select("title video_duration master_details_id").lean(),
  ]);

  for (const m of masters) {
    catalog.set(String(m._id), {
      title: m.title ?? null,
      duration: durationSeconds(m.video_duration),
      course_id: m.course ? String(m.course) : null,
    });
  }

  const seriesIds = [...new Set(episodes.map((e) => String(e.master_details_id)).filter(Boolean))];
  const series = seriesIds.length
    ? await MasterDetail.collection
        .find({ _id: { $in: toObjectIds(seriesIds) } }, { projection: { title: 1, course: 1 } })
        .toArray()
    : [];
  const seriesById = new Map(series.map((s) => [String(s._id), s]));
  for (const e of episodes) {
    const parent = seriesById.get(String(e.master_details_id));
    catalog.set(String(e._id), {
      title: e.title ?? parent?.title ?? null,
      duration: durationSeconds(e.video_duration),
      course_id: parent?.course ? String(parent.course) : null,
    });
  }
  return catalog;
};

// Adds catalog details and completion to each watch row.
const describeRows = (rows, catalog) =>
  rows.map((row) => {
    const video = catalog.get(String(row._id.media));
    const duration = video?.duration ?? durationSeconds(row.row_duration);
    return {
      user_id: String(row._id.user),
      media_id: String(row._id.media),
      title: video?.title ?? row.row_title ?? null,
      course_id: video?.course_id ?? null,
      duration_seconds: duration,
      position_seconds: row.position,
      watch_seconds: row.seconds,
      completed: duration ? row.position >= duration * COMPLETION_RATIO : false,
      progress_percent: duration ? percent(row.position, duration) : null,
      last_watched: row.last ?? null,
    };
  });

const totalsOf = (videos) => {
  const watchSeconds = videos.reduce((sum, v) => sum + v.watch_seconds, 0);
  const lastActive = videos.reduce((latest, v) => (v.last_watched && (!latest || v.last_watched > latest) ? v.last_watched : latest), null);
  return {
    videos_watched: videos.length,
    videos_completed: videos.filter((v) => v.completed).length,
    watch_time_seconds: watchSeconds,
    watch_time: formatSeconds(watchSeconds),
    last_active: lastActive,
  };
};

// Number of current (active, published, not archived) videos in each course.
const courseSizes = async (courseIds) => {
  const sizes = new Map(courseIds.map((id) => [String(id), 0]));
  if (!courseIds.length) return sizes;
  const live = { is_active: 1, is_archived: 0, is_published: 1 };
  const masters = await MasterDetail.collection
    .find({ course: { $in: courseIds }, ...live }, { projection: { sho_type: 1, course: 1 } })
    .toArray();
  const courseOfSeries = new Map();
  for (const m of masters) {
    if (m.sho_type === 2) courseOfSeries.set(String(m._id), String(m.course));
    else sizes.set(String(m.course), (sizes.get(String(m.course)) || 0) + 1);
  }
  if (courseOfSeries.size) {
    const counts = await Episode.aggregate([
      {
        $match: {
          master_details_id: { $in: toObjectIds([...courseOfSeries.keys()]) },
          is_active: true,
          is_archived: false,
          is_published: true,
        },
      },
      { $group: { _id: "$master_details_id", count: { $sum: 1 } } },
    ]);
    for (const c of counts) {
      const course = courseOfSeries.get(String(c._id));
      if (course) sizes.set(course, (sizes.get(course) || 0) + c.count);
    }
  }
  return sizes;
};

// ---------------------------------------------------------------------------
// Public
// ---------------------------------------------------------------------------

/**
 * One row per student, for a teacher's / parent's / school admin's student list.
 * Students that are archived or not student accounts are left out.
 *
 * @param {object} p
 * @param {Array<string|ObjectId>} p.studentIds  students the caller may see
 * @param {string} [p.className]  exact class
 * @param {string} [p.section]    exact section
 * @param {string} [p.search]     part of the first or last name
 * @param {number|string} [p.page]
 * @param {number|string} [p.limit]  at most 100
 */
export const getStudentsSummary = async ({ studentIds, className, section, search, page, limit } = {}) => {
  const pageNo = positiveInt(page, 1, "page");
  const pageSize = positiveInt(limit, DEFAULT_PAGE_SIZE, "limit", MAX_PAGE_SIZE);
  const ids = toObjectIds(studentIds);
  const empty = {
    students: [],
    pagination: { total: 0, page: pageNo, limit: pageSize, totalPages: 0 },
    time_meaning: TIME_MEANING,
  };
  if (!ids.length) return empty;

  const query = activeStudentsQuery(ids);
  const cls = cleanText(className);
  const sec = cleanText(section);
  const term = cleanText(search);
  if (cls) query.$and.push({ class: cls });
  if (sec) query.$and.push({ section: sec });
  if (term) {
    const pattern = new RegExp(escapeRegex(term), "i");
    query.$and.push({ $or: [{ first_name: pattern }, { last_name: pattern }] });
  }

  const total = await User.countDocuments(query);
  if (!total) return empty;

  const students = await User.find(query)
    .select(STUDENT_FIELDS)
    .sort({ first_name: 1, last_name: 1, _id: 1 })
    .skip((pageNo - 1) * pageSize)
    .limit(pageSize)
    .lean();

  const rows = await watchRows(students.map((s) => s._id));
  const catalog = await catalogFor(toObjectIds(rows.map((r) => String(r._id.media))));
  const videosByUser = new Map();
  for (const video of describeRows(rows, catalog)) {
    const list = videosByUser.get(video.user_id) || [];
    list.push(video);
    videosByUser.set(video.user_id, list);
  }

  return {
    students: students.map((student) => ({
      ...studentBase(student),
      ...totalsOf(videosByUser.get(String(student._id)) || []),
    })),
    pagination: { total, page: pageNo, limit: pageSize, totalPages: Math.ceil(total / pageSize) },
    time_meaning: TIME_MEANING,
  };
};

/**
 * One student's progress: totals, per course, and the most recently watched videos.
 *
 * @param {object} p
 * @param {object|string} p.student  the student document (req.student from
 *                                   requireStudentAccess) or a student id
 * @param {number|string} [p.recentLimit]  recent videos to return (default 20, max 50)
 */
export const getStudentDetail = async ({ student, recentLimit } = {}) => {
  const recentCount = positiveInt(recentLimit, 20, "recentLimit", MAX_RECENT);
  const [id] = toObjectIds([student?._id ?? student]);
  if (!id) fail("Student not found", 404);

  const user = await User.findOne(activeStudentsQuery([id])).select(STUDENT_FIELDS).lean();
  if (!user) fail("Student not found", 404);

  const rows = await watchRows([id]);
  const catalog = await catalogFor(toObjectIds(rows.map((r) => String(r._id.media))));
  const videos = describeRows(rows, catalog);

  // Per course.
  const byCourse = new Map();
  for (const video of videos) {
    const key = video.course_id || "other";
    const list = byCourse.get(key) || [];
    list.push(video);
    byCourse.set(key, list);
  }
  const courseIds = toObjectIds([...byCourse.keys()].filter((key) => key !== "other"));
  const [courseDocs, sizes] = await Promise.all([
    courseIds.length
      ? mongoose.connection
          .collection("courses")
          .find({ _id: { $in: courseIds } }, { projection: { title: 1 } })
          .toArray()
      : [],
    courseSizes(courseIds),
  ]);
  const courseTitles = new Map(courseDocs.map((c) => [String(c._id), c.title ?? null]));

  const courses = [...byCourse].map(([courseId, list]) => {
    const totals = totalsOf(list);
    const totalVideos = courseId === "other" ? null : sizes.get(courseId) || 0;
    return {
      course_id: courseId === "other" ? null : courseId,
      course_title: courseId === "other" ? "Other videos" : courseTitles.get(courseId) ?? null,
      total_videos: totalVideos,
      completion_percent: totalVideos ? percent(totals.videos_completed, totalVideos) : null,
      ...totals,
    };
  });
  courses.sort((a, b) => (b.last_active?.getTime?.() || 0) - (a.last_active?.getTime?.() || 0));

  const recent = [...videos]
    .sort((a, b) => (b.last_watched?.getTime?.() || 0) - (a.last_watched?.getTime?.() || 0))
    .slice(0, recentCount)
    .map(({ user_id, ...video }) => ({
      ...video,
      course_title: video.course_id ? courseTitles.get(video.course_id) ?? null : null,
    }));

  return {
    student: studentBase(user),
    totals: totalsOf(videos),
    courses,
    recent,
    completion_ratio: COMPLETION_RATIO,
    time_meaning: TIME_MEANING,
  };
};
