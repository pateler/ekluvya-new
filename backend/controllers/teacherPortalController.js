// Teacher dashboard endpoints. Routes run protect + requireRole("teacher"); every handler narrows to
// the teacher's own assignment (services/teacherScope.js) and returns an explicit field list.
import mongoose from "mongoose";
import ChapterNote from "../models/ChapterNote.js";
import Rating from "../models/Rating.js";
import User from "../models/User.js";
import { Attempt, Doubt, LiveSession, QuickCheck } from "../models/Learning.js";
import LiveRegistration from "../models/LiveRegistration.js";
import { workersEnabled, isProductionDeploy } from "../lib/safety.js";
import { buildClassOverview, buildStudentOverview } from "../services/teacherDashboardService.js";
import { getClassSummary, getStudentSummary } from "../services/teacherSummaryService.js";
import { answerDoubt, verifyAnswer } from "../services/doubtService.js";
import { archiveQuickCheck, createQuickCheck, updateQuickCheck } from "../services/quickCheckService.js";
import { cancelSession, createSession } from "../services/liveService.js";
import { getDownloadUrl, uploadChapterNote } from "../services/notesDownloadService.js";
import { moderateText } from "../services/moderationService.js";
import { findClass, httpError, myStudentIdSet, shortName, teacherClasses, teacherContent } from "../services/teacherScope.js";

export const handle = (fn) => async (req, res) => {
  try {
    const data = await fn(req);
    return res.json({ success: true, data });
  } catch (error) {
    if (!error?.statusCode) console.error("teacher portal:", error);
    return res.status(error?.statusCode || 500).json({ success: false, message: error?.statusCode ? error.message : "Something went wrong" });
  }
};
const language = (req) => (req.query.lang === "hi" ? "hi" : "en");
export const classView = ({ studentIds, ...c }) => ({ ...c, student_count: studentIds.length });

// ---------------------------------------------------------------- class and student

export const overview = handle(async (req) => {
  const { classes, selected } = await findClass(req.user._id, req.query.class);
  const base = { classes: classes.map(classView), selected: selected ? selected.key : null };
  return selected ? { ...base, ...(await buildClassOverview(selected)) } : base;
});

export const classSummary = handle(async (req) => {
  const { selected } = await findClass(req.user._id, req.query.class);
  return selected ? getClassSummary(req.user._id, selected, language(req)) : { summary: null };
});

// requireStudentAccess("teacher") has set req.student.
const classOfStudent = async (req) => {
  const classes = await teacherClasses(req.user._id);
  const selected = classes.find((c) => c.studentIds.some((id) => String(id) === String(req.student._id)));
  if (!selected) throw httpError("Student not found", 404);
  return selected;
};

export const studentOverview = handle(async (req) => {
  const data = await buildStudentOverview(req.student, await classOfStudent(req));
  if (!data) throw httpError("Student not found", 404);
  return data;
});

export const studentSummary = handle(async (req) => getStudentSummary(req.student, await classOfStudent(req), language(req)));

export const content = handle(async (req) => {
  const { classes, chapters, videos } = await teacherContent(req.user._id);
  const byChapter = new Map();
  for (const video of videos.values()) {
    if (!byChapter.has(video.chapter_id)) byChapter.set(video.chapter_id, []);
    byChapter.get(video.chapter_id).push({ id: video.id, title: video.title, duration_sec: video.duration_sec });
  }
  return {
    classes: classes.map(classView),
    chapters: [...chapters.values()]
      .map((c) => ({ ...c, videos: byChapter.get(c.id) ?? [] }))
      .sort((a, b) => a.class.localeCompare(b.class) || a.subject.localeCompare(b.subject) || a.title.localeCompare(b.title)),
  };
});

// ---------------------------------------------------------------- doubts

export const names = async (ids) => {
  const users = await User.find({ _id: { $in: [...new Set(ids.filter(Boolean).map(String))] } })
    .select("first_name last_name name")
    .lean();
  return new Map(users.map((u) => [String(u._id), shortName(u)]));
};

export const doubtView = (doubt, who, chapters, me) => ({
  id: String(doubt._id),
  chapter_id: String(doubt.chapterId),
  chapter: chapters.get(String(doubt.chapterId))?.title ?? null,
  subject: chapters.get(String(doubt.chapterId))?.subject ?? null,
  title: doubt.title,
  body: doubt.body,
  author_name: who.get(String(doubt.authorId)) || "Student",
  moderation_status: doubt.moderationStatus,
  upvote_count: doubt.upvotes?.length || 0,
  answered: (doubt.answers || []).some((a) => a.isTeacherVerified),
  created_at: doubt.createdAt,
  answers: (doubt.answers || []).map((a) => ({
    id: String(a._id),
    body: a.body,
    author_name: who.get(String(a.authorId)) || "Student",
    role: a.role,
    mine: String(a.authorId) === String(me),
    is_teacher_verified: Boolean(a.isTeacherVerified),
    created_at: a.createdAt,
  })),
});

// Doubts asked by the teacher's students (drafts do not exist server-side; only posted doubts).
export async function doubtScope(teacherId) {
  const students = await myStudentIdSet(teacherId);
  return { authorId: { $in: [...students].map((id) => new mongoose.Types.ObjectId(id)) } };
}
export async function ownDoubt(teacherId, doubtId) {
  const doubt = await Doubt.findOne({ _id: doubtId, ...(await doubtScope(teacherId)) }).lean();
  if (!doubt) throw httpError("Doubt not found", 404);
  return doubt;
}
export async function oneDoubt(req, id) {
  const [doubt, { chapters }] = await Promise.all([ownDoubt(req.user._id, id), teacherContent(req.user._id)]);
  const who = await names([doubt.authorId, ...(doubt.answers || []).map((a) => a.authorId)]);
  return doubtView(doubt, who, chapters, req.user._id);
}

export const doubts = handle(async (req) => {
  const { chapters } = await teacherContent(req.user._id);
  const rows = await Doubt.find(await doubtScope(req.user._id)).sort({ createdAt: -1 }).limit(300).lean();
  const who = await names(rows.flatMap((d) => [d.authorId, ...(d.answers || []).map((a) => a.authorId)]));
  const items = rows.map((d) => doubtView(d, who, chapters, req.user._id));
  const flagged = (d) => d.moderation_status !== "approved";
  const match = { unanswered: (d) => !d.answered && !flagged(d), answered: (d) => d.answered && !flagged(d), flagged };
  const counts = Object.fromEntries(Object.entries(match).map(([k, fn]) => [k, items.filter(fn).length]));
  const filter = match[req.query.status];
  return {
    counts: { ...counts, all: items.length },
    items: items.filter((d) => (!filter || filter(d)) && (!req.query.chapter || d.chapter_id === req.query.chapter) && (!req.query.subject || d.subject === req.query.subject)),
  };
});

export const doubtAnswer = handle(async (req) => {
  await ownDoubt(req.user._id, req.params.id);
  await answerDoubt(req.user, req.params.id, req.body.body);
  return oneDoubt(req, req.params.id);
});

export const doubtVerify = handle(async (req) => {
  await ownDoubt(req.user._id, req.params.id);
  await verifyAnswer(req.user._id, req.params.id, req.body.answer_id);
  return oneDoubt(req, req.params.id);
});

// Hides the question from other students and puts it in the admin review queue (moderation_status=pending).
export const doubtFlag = handle(async (req) => {
  await ownDoubt(req.user._id, req.params.id);
  await Doubt.updateOne(
    { _id: req.params.id },
    { $set: { moderationStatus: "pending", moderationReason: `teacher: ${req.body.reason}`, moderatedBy: req.user._id, moderatedAt: new Date() } },
  );
  return oneDoubt(req, req.params.id);
});

// ---------------------------------------------------------------- quick checks

export const checkView = (c, video, chapters, stats, me) => ({
  id: String(c._id),
  video_id: String(c.lessonId),
  video_title: video?.title ?? null,
  chapter_id: video?.chapter_id ?? null,
  chapter: chapters.get(video?.chapter_id)?.title ?? null,
  trigger_type: c.triggerType,
  trigger_sec: c.triggerSec,
  prompt: c.prompt,
  options: c.options,
  correct_answer: c.correctAnswer,
  explanation: c.explanation,
  topic_tags: c.topicTags ?? [],
  mine: String(c.createdBy) === String(me),
  attempts: stats?.attempts ?? 0,
  percent_correct: stats?.attempts ? Math.round((stats.correct / stats.attempts) * 100) : null,
});

export const checks = handle(async (req) => {
  const { chapters, videos } = await teacherContent(req.user._id);
  const rows = await QuickCheck.find({
    isArchived: { $ne: true },
    $or: [{ createdBy: req.user._id }, { lessonId: { $in: [...videos.keys()] } }],
  })
    .sort({ createdAt: -1 })
    .limit(200)
    .lean();
  const stats = await Attempt.aggregate([
    { $match: { quickCheckId: { $in: rows.map((r) => r._id) } } },
    { $group: { _id: "$quickCheckId", attempts: { $sum: 1 }, correct: { $sum: { $cond: [{ $eq: ["$score", 100] }, 1, 0] } } } },
  ]);
  const byId = new Map(stats.map((s) => [String(s._id), s]));
  return { items: rows.map((r) => checkView(r, videos.get(String(r.lessonId)), chapters, byId.get(String(r._id)), req.user._id)) };
});

export async function checkedVideo(teacherId, videoId, triggerType, triggerSec) {
  const { videos } = await teacherContent(teacherId);
  const video = videos.get(String(videoId));
  if (!video) throw httpError("This video is not in your classes", 403);
  if (triggerType === "timestamp" && video.duration_sec && triggerSec > video.duration_sec) {
    throw httpError("The time is past the end of the video");
  }
  return video;
}

export const checkCreate = handle(async (req) => {
  await checkedVideo(req.user._id, req.body.video_id, req.body.trigger_type, req.body.trigger_sec);
  const doc = await createQuickCheck(req.user._id, req.body);
  return { id: String(doc._id) };
});

export const checkUpdate = handle(async (req) => {
  const doc = await QuickCheck.findOne({ _id: req.params.id, createdBy: req.user._id, isArchived: { $ne: true } }).lean();
  if (!doc) throw httpError("Quick check not found", 404);
  await checkedVideo(req.user._id, doc.lessonId, req.body.trigger_type, req.body.trigger_sec);
  await updateQuickCheck(req.user._id, req.params.id, req.body, true);
  return { id: req.params.id };
});

export const checkRemove = handle(async (req) => archiveQuickCheck(req.user._id, req.params.id, true));

// ---------------------------------------------------------------- live sessions

const reminderState = () => (isProductionDeploy() && workersEnabled() ? "scheduled" : "off");

export const liveList = handle(async (req) => {
  const classes = await teacherClasses(req.user._id);
  const rows = await LiveSession.find({ createdBy: req.user._id }).select("-registeredUserIds").sort({ scheduledAt: -1 }).limit(100).lean();
  const counts = await LiveRegistration.aggregate([
    { $match: { session_id: { $in: rows.map((r) => r._id) }, status: "registered" } },
    { $group: { _id: "$session_id", count: { $sum: 1 } } },
  ]);
  const byId = new Map(counts.map((c) => [String(c._id), c.count]));
  const now = Date.now();
  return {
    classes: classes.map(classView),
    reminders: reminderState(),
    items: rows.map((s) => ({
      id: String(s._id),
      title: s.title,
      description: s.description || "",
      class: s.className || null,
      section: s.section || null,
      subject: s.subject || null,
      chapter: s.chapterSlug || null,
      scheduled_at: s.scheduledAt,
      duration_min: s.durationMin,
      join_url: s.joinUrl,
      registrations: byId.get(String(s._id)) ?? 0,
      status: s.isCancelled ? "cancelled" : s.scheduledAt.getTime() + s.durationMin * 60000 < now ? "past" : "upcoming",
    })),
  };
});

export const liveFields = async (teacherId, body) => {
  const { selected } = await findClass(teacherId, body.class_key);
  if (!selected) throw httpError("You have no classes yet", 403);
  return { schoolCode: selected.school_code, className: selected.class, section: selected.section, subject: body.subject || undefined };
};

export const liveCreate = handle(async (req) => {
  const fields = await liveFields(req.user._id, req.body);
  const me = await User.findById(req.user._id).select("first_name last_name name").lean();
  const session = await createSession(req.user._id, { ...req.body, chapter_slug: req.body.chapter, faculty_name: shortName(me) });
  await LiveSession.updateOne({ _id: session.id }, { $set: fields });
  return { id: session.id };
});

export const liveUpdate = handle(async (req) => {
  const fields = await liveFields(req.user._id, req.body);
  const b = req.body;
  const result = await LiveSession.updateOne(
    { _id: req.params.id, createdBy: req.user._id, isCancelled: { $ne: true } },
    {
      $set: {
        ...fields,
        title: b.title,
        description: b.description ?? "",
        chapterSlug: b.chapter,
        scheduledAt: new Date(b.scheduled_at),
        durationMin: b.duration_min,
        joinUrl: b.join_url,
      },
    },
  );
  if (!result.matchedCount) throw httpError("Session not found", 404);
  return { id: req.params.id };
});

export const liveCancel = handle(async (req) => cancelSession(req.params.id, req.user._id));

// ---------------------------------------------------------------- chapter notes

export const noteView = (n, chapters, me) => ({
  id: String(n._id),
  chapter_id: String(n.chapter_id),
  chapter: chapters.get(String(n.chapter_id))?.title ?? null,
  title: n.title,
  language: n.language,
  file_size_bytes: n.file_size_bytes ?? null,
  mine: String(n.created_by) === String(me),
  created_at: n.created_at,
});

export const notes = handle(async (req) => {
  const { chapters } = await teacherContent(req.user._id);
  const rows = await ChapterNote.find({ chapter_id: { $in: [...chapters.keys()] }, is_active: true, is_archived: { $ne: true } })
    .sort({ created_at: -1 })
    .limit(200)
    .lean();
  return { items: rows.map((n) => noteView(n, chapters, req.user._id)) };
});

export const ownNote = async (teacherId, id) => {
  const note = await ChapterNote.findOne({ _id: id, created_by: teacherId, is_archived: { $ne: true } }).lean();
  if (!note) throw httpError("Notes not found", 404);
  return note;
};

export const noteDownload = handle(async (req) => {
  await ownNote(req.user._id, req.params.id);
  return getDownloadUrl(req.user._id, req.params.id, { owner: true });
});

export const noteRemove = handle(async (req) => {
  await ownNote(req.user._id, req.params.id);
  await ChapterNote.updateOne({ _id: req.params.id }, { $set: { is_archived: true, is_active: false } });
  return { id: req.params.id, archived: true };
});

// Replace = upload the new file with the same details, then archive the old row (nothing is deleted).
export const noteReplace = handle(async (req) => {
  const old = await ownNote(req.user._id, req.params.id);
  const note = await uploadChapterNote(req.user._id, "teacher", req.file, {
    chapter_id: String(old.chapter_id),
    content_type: old.content_type,
    title: req.body?.title?.trim() || old.title,
    language: old.language,
    is_free: false,
    order: old.order,
  });
  await ChapterNote.updateOne({ _id: old._id }, { $set: { is_archived: true, is_active: false } });
  return { id: note.id };
});

// ---------------------------------------------------------------- feedback

// "The teacher's videos" (assumption): videos of the chapters in the teacher's classes and subjects.
export const feedback = handle(async (req) => {
  const { videos, chapters } = await teacherContent(req.user._id);
  const ids = [...videos.keys()].map((id) => new mongoose.Types.ObjectId(id));
  const rows = await Rating.find({ master_details_id: { $in: ids }, is_archived: { $ne: true }, moderation_status: { $ne: "flagged" } })
    .select("user_id master_details_id rating_points review feed_back moderation_status updated_at created_at")
    .sort({ updated_at: -1 })
    .limit(2000)
    .lean();
  const who = await names(rows.slice(0, 200).map((r) => r.user_id));
  const average = (list) => (list.length ? Number((list.reduce((s, r) => s + r.rating_points, 0) / list.length).toFixed(2)) : null);
  const when = (r) => r.updated_at || r.created_at;

  // Only moderated text leaves the server: approved reviews, and old free text that passes the filter now.
  const textOf = (r) => {
    if (r.moderation_status === "pending") return "";
    const value = String((r.moderation_status === "approved" ? r.review : "") || r.feed_back || "").trim();
    return value && moderateText(value).status === "approved" ? value.slice(0, 500) : "";
  };

  const months = new Map();
  for (const r of rows) {
    if (!when(r)) continue;
    const key = new Date(when(r).getTime() + 5.5 * 3600000).toISOString().slice(0, 7);
    months.set(key, [...(months.get(key) ?? []), r]);
  }
  const perVideo = new Map();
  for (const r of rows) perVideo.set(String(r.master_details_id), [...(perVideo.get(String(r.master_details_id)) ?? []), r]);

  return {
    count: rows.length,
    average: average(rows),
    distribution: [5, 4, 3, 2, 1].map((stars) => ({ stars, count: rows.filter((r) => Math.round(r.rating_points) === stars).length })),
    trend: [...months].sort().slice(-6).map(([month, list]) => ({ month, average: average(list), count: list.length })),
    videos: [...perVideo]
      .map(([id, list]) => ({
        id,
        title: videos.get(id)?.title ?? "Video",
        chapter: chapters.get(videos.get(id)?.chapter_id)?.title ?? null,
        average: average(list),
        count: list.length,
      }))
      .sort((a, b) => b.count - a.count),
    reviews: rows
      .slice(0, 200)
      .map((r) => ({ name: who.get(String(r.user_id)) || "Student", stars: r.rating_points, text: textOf(r), video: videos.get(String(r.master_details_id))?.title ?? "Video", at: when(r) }))
      .filter((r) => r.text)
      .slice(0, 20),
  };
});
