// Teacher dashboard. Routes must run sign-in and requireRole("teacher") first, and
// requireStudentAccess("teacher") before getStudentProgress (middleware/rbac.js).
// A teacher only ever sees students linked to them by an active teacher link.
import StudentLink from "../models/StudentLink.js";
import User from "../models/User.js";
import Watch from "../models/WatchDurationHistoryStudio.js";
import { ROLE, roleFilter } from "../lib/roles.js";
import { listStudentIdsFor } from "../services/studentLink.service.js";
import {
  getStudentDetail,
  getStudentsSummary,
  TIME_MEANING,
} from "../services/studentProgress.service.js";

const ACTIVE_WINDOW_DAYS = 7;

// Expected errors carry statusCode and a message safe to show; anything else is logged.
const sendError = (res, error, fallback) => {
  if (!error?.statusCode) console.error(`${fallback}:`, error);
  return res.status(error?.statusCode || 500).json({
    success: false,
    message: error?.statusCode ? error.message : fallback,
    ...(error?.details ? { details: error.details } : {}),
  });
};

const myStudentIds = (req, query = {}) =>
  listStudentIdsFor({
    linkedUserId: req.user._id,
    linkType: ROLE.TEACHER,
    className: query.class,
    section: query.section,
  });

// GET /api/teacher/summary
// Headline numbers: linked students, how many watched anything in the last 7 days.
export const getDashboard = async (req, res) => {
  try {
    const linkedIds = await myStudentIds(req);
    const studentIds = linkedIds.length
      ? await User.distinct("_id", {
          $and: [
            { _id: { $in: linkedIds } },
            roleFilter(ROLE.STUDENT),
            { is_archived: { $nin: [1, true] } },
          ],
        })
      : [];
    const since = new Date(Date.now() - ACTIVE_WINDOW_DAYS * 24 * 60 * 60 * 1000);
    const activeIds = studentIds.length
      ? await Watch.distinct("user_id", { user_id: { $in: studentIds }, updated_at: { $gte: since } })
      : [];

    return res.json({
      success: true,
      data: {
        total_students: studentIds.length,
        active_students: activeIds.length,
        inactive_students: studentIds.length - activeIds.length,
        active_window_days: ACTIVE_WINDOW_DAYS,
        time_meaning: TIME_MEANING,
      },
    });
  } catch (error) {
    return sendError(res, error, "Unable to load the dashboard");
  }
};

// GET /api/teacher/classes
// Class / section pairs the teacher is linked through, with linked student counts.
export const getMyClasses = async (req, res) => {
  try {
    const rows = await StudentLink.aggregate([
      { $match: { linked_user_id: req.user._id, link_type: ROLE.TEACHER, status: "active" } },
      {
        $group: {
          _id: { school_code: "$school_code", class: "$class", section: "$section" },
          students: { $addToSet: "$student_id" },
        },
      },
      {
        $project: {
          _id: 0,
          school_code: "$_id.school_code",
          class: "$_id.class",
          section: "$_id.section",
          student_count: { $size: "$students" },
        },
      },
      { $sort: { school_code: 1, class: 1, section: 1 } },
    ]);
    return res.json({ success: true, data: rows });
  } catch (error) {
    return sendError(res, error, "Unable to load classes");
  }
};

// GET /api/teacher/students?class=&section=&search=&page=&limit=
export const getMyStudents = async (req, res) => {
  try {
    const studentIds = await myStudentIds(req, req.query);
    const data = await getStudentsSummary({
      studentIds,
      search: req.query.search,
      page: req.query.page,
      limit: req.query.limit,
    });
    return res.json({ success: true, data });
  } catch (error) {
    return sendError(res, error, "Unable to load students");
  }
};

// GET /api/teacher/students/:studentId?recent=
// req.student is set by requireStudentAccess("teacher").
export const getStudentProgress = async (req, res) => {
  try {
    const data = await getStudentDetail({
      student: req.student,
      recentLimit: req.query.recent,
    });
    return res.json({ success: true, data });
  } catch (error) {
    return sendError(res, error, "Unable to load student progress");
  }
};

// GET /api/teacher/progress-heatmap[?class=&section=&chapters=8]
// Linked students × the chapters they have worked on most, from chapter_progress (F1 roll-ups).
// values[i][j] is student i's best percent_complete on chapter j across their profiles (0 when untouched).
// Response: { success, data: { students: [{ id, name }], chapters: [{ id, title }], values: number[][] } }
const HEATMAP_MAX_STUDENTS = 40;
export const getProgressHeatmap = async (req, res) => {
  try {
    const { default: ChapterProgress } = await import("../models/ChapterProgress.js");
    const { default: Chapter } = await import("../models/Chapter.js");
    const maxChapters = Math.min(Math.max(Number.parseInt(req.query.chapters, 10) || 8, 1), 20);

    const linkedIds = await myStudentIds(req, req.query);
    const students = linkedIds.length
      ? await User.find({
          $and: [{ _id: { $in: linkedIds } }, roleFilter(ROLE.STUDENT), { is_archived: { $nin: [1, true] } }],
        })
          .select("name first_name last_name")
          .sort({ name: 1 })
          .limit(HEATMAP_MAX_STUDENTS)
          .lean()
      : [];
    const studentIds = students.map((s) => s._id);
    if (!studentIds.length) {
      return res.json({ success: true, data: { students: [], chapters: [], values: [] } });
    }

    const top = await ChapterProgress.aggregate([
      { $match: { user_id: { $in: studentIds } } },
      { $group: { _id: "$chapter_id", learners: { $addToSet: "$user_id" } } },
      { $project: { learners: { $size: "$learners" } } },
      { $sort: { learners: -1, _id: 1 } },
      { $limit: maxChapters },
    ]);
    const chapterIds = top.map((t) => t._id);
    const [oldChapters, rows] = await Promise.all([
      Chapter.find({ _id: { $in: chapterIds } }).select("title").lean(),
      ChapterProgress.aggregate([
        { $match: { user_id: { $in: studentIds }, chapter_id: { $in: chapterIds } } },
        { $group: { _id: { u: "$user_id", c: "$chapter_id" }, pct: { $max: "$percent_complete" } } },
      ]),
    ]);
    const titles = new Map();
    for (const c of oldChapters) {
      const t = typeof c.title === "string" ? c.title : c.title?.en || Object.values(c.title || {})[0];
      titles.set(String(c._id), t || "Chapter");
    }
    const pct = new Map(rows.map((r) => [`${r._id.u}:${r._id.c}`, Math.round(Number(r.pct) || 0)]));

    return res.json({
      success: true,
      data: {
        students: students.map((s) => ({
          id: String(s._id),
          name: s.name || [s.first_name, s.last_name].filter(Boolean).join(" ") || "Student",
        })),
        chapters: chapterIds.map((id) => ({ id: String(id), title: titles.get(String(id)) || "Chapter" })),
        values: students.map((s) => chapterIds.map((c) => pct.get(`${s._id}:${c}`) ?? 0)),
      },
    });
  } catch (error) {
    return sendError(res, error, "Unable to load the progress heatmap");
  }
};
