// Teacher API v2 (/api/teacher/v2). Routers run anyAuth + role/assignment middleware first; every response goes through
// the allow-list (lib/portalTemplates.js). Reuses the dashboard builders and the old doubt/quick-check/live services.
import mongoose from "mongoose";
import { isProductionDeploy, workersEnabled } from "../lib/safety.js";
import ExamResult from "../models/ExamResult.js";
import User from "../models/User.js";
import Rating from "../models/Rating.js";
import TeacherResource from "../models/TeacherResource.js";
import LiveRegistration from "../models/LiveRegistration.js";
import { Attempt, Doubt, LiveSession, QuickCheck } from "../models/Learning.js";
import { allowTeacher } from "../lib/portalTemplates.js";
import { MIN_COHORT, teacherRules } from "../config/teacherRules.js";
import { audit } from "../services/accessAuditService.js";
import { resolveTeacherClasses } from "../services/teacherAssignmentService.js";
import { buildClassOverview, buildStudentOverview } from "../services/teacherDashboardService.js";
import { studentSections } from "../services/teacherSummaryService.js";
import { classAnalysis } from "../services/teacherSummaryService.js";
import { ensureDigest } from "../services/ai/digestService.js";
import { classFacts, currentWeek, studentFacts } from "../services/portalFacts.js";
import { cohortComparison } from "../services/analytics/classStatsService.js";
import { lastTests } from "../services/analytics/scoreService.js";
import { answerDoubt, verifyAnswer } from "../services/doubtService.js";
import { archiveQuickCheck, createQuickCheck, updateQuickCheck } from "../services/quickCheckService.js";
import { cancelSession, createSession } from "../services/liveService.js";
import { moderateText } from "../services/moderationService.js";
import { notify } from "../services/notificationInboxService.js";
import { httpError, shortName, teacherContent } from "../services/teacherScope.js";
import { checkView, checkedVideo, classView, doubtScope, doubtView, names, oneDoubt, ownDoubt, liveFields } from "./teacherPortalController.js";
import { MAX_BYTES, previewFor, readLocal, safeFileName, storeResource, validateFile } from "../services/resourceStorage.js";

export const handle = (fn) => async (req, res) => {
  try {
    const data = await fn(req, res);
    if (data !== undefined && data !== res && !res.headersSent) return res.json({ success: true, data }); // handlers that already replied return res
    return undefined;
  } catch (error) {
    if (!error?.statusCode) console.error("teacher portal v2:", error);
    return res.status(error?.statusCode || 500).json({ success: false, message: error?.statusCode ? error.message : "Something went wrong" });
  }
};
const paginate = (list, { page, limit }) => ({ rows: list.slice((page - 1) * limit, page * limit), total: list.length, page, limit });
const label = (c) => `Class ${c.class}${c.section ? ` ${c.section}` : ""}`;
const rulesView = () => ({ ...teacherRules(), min_cohort: MIN_COHORT });
const classBlock = (c) => classView(c);

// ------------------------------------------------------------ classes

export const myAssignments = handle(async (req) => allowTeacher("me", { assignments: (await resolveTeacherClasses(req.user._id)).map((c) => ({ ...classBlock(c), subjects: c.subjects ?? [] })), mode: (process.env.TEACHER_ASSIGNMENT_MODE || "both") }));
export const classes = handle(async (req) => allowTeacher("classes", { classes: (await resolveTeacherClasses(req.user._id)).map(classBlock) }));
export const statusRules = handle(async () => allowTeacher("rules", rulesView()));

export const classOverview = handle(async (req) => {
  const o = await buildClassOverview(req.teacherClass);
  return allowTeacher("classOverview", { class: classBlock(req.teacherClass), today: o.today, sample: o.sample, stats: o.stats, rules: o.rules });
});

const SORTS = {
  name: (s) => s.name.toLowerCase(), average: (s) => s.average ?? -1, syllabus: (s) => s.syllabus ?? -1, streak: (s) => s.streak,
  last_active: (s) => s.last_active_day ?? "", week_minutes: (s) => s.week_minutes, status: (s) => ({ attention: 0, on_track: 1, excelling: 2 })[s.status],
};

/** Filtered, stably sorted rows of one class (shared by the list and the CSV export). */
export async function filteredStudents(selected, { search, status, subject, sort, order }) {
  const o = await buildClassOverview(selected);
  let rows = o.students;
  if (search) rows = rows.filter((s) => s.name.toLowerCase().includes(search.toLowerCase()));
  if (status) rows = rows.filter((s) => s.status === status);
  if (subject) rows = rows.filter((s) => s.subjects.some((x) => x.name === subject)).map((s) => ({ ...s, average: s.subjects.find((x) => x.name === subject).average }));
  const dir = order === "desc" ? -1 : 1;
  const key = SORTS[sort];
  rows = [...rows].sort((a, b) => ((key(a) > key(b)) - (key(a) < key(b))) * dir || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  return { rows, subjects: o.subjects };
}

export const students = handle(async (req) => {
  const { rows, subjects } = await filteredStudents(req.teacherClass, req.query);
  const p = paginate(rows, req.query);
  return allowTeacher("students", { students: p.rows, subjects, page: p.page, limit: p.limit, total: p.total });
});

const csvCell = (value) => {
  let s = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // spreadsheet formula injection
  return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};
export const exportCsv = handle(async (req, res) => {
  const { rows } = await filteredStudents(req.teacherClass, req.query);
  await audit(req, { targetType: "export", targetId: req.teacherClass.key, action: "teacher_export_csv" });
  const head = ["Name", "Class", "Section", "Average %", "Syllabus %", "Streak (days)", "Last active", "Minutes this week", "Status"];
  const lines = [head, ...rows.map((s) => [s.name, s.class, s.section, s.average, s.syllabus, s.streak, s.last_active_day, s.week_minutes, s.status])];
  const day = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
  const file = `class-${req.teacherClass.class}${req.teacherClass.section ? `-${req.teacherClass.section}` : ""}-${day}.csv`.replace(/[^\w.-]+/g, "_");
  res.set({ "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${file}"`, "Cache-Control": "no-store" });
  res.send(`\uFEFF${lines.map((l) => l.map(csvCell).join(",")).join("\r\n")}\r\n`);
  return undefined;
});

// ------------------------------------------------------------ student

export const studentDetail = handle(async (req) => {
  const d = await buildStudentOverview(req.student, req.teacherClass);
  if (!d) throw httpError("Student not found", 404);
  const klass = await buildClassOverview(req.teacherClass);
  await audit(req, { targetType: "student", targetId: req.student._id, action: "teacher_view_student" });
  const asResults = d.exams.map((e) => ({ day: e.day, percent: e.score }));
  return allowTeacher("studentDetail", {
    ...d,
    exams: d.exams.slice(0, 10), exams_view_all: d.exams.length > 10,
    trend: lastTests(asResults, 8),
    comparison: cohortComparison(d.stats.average, klass.students.map((s) => s.average)),
  });
});

export const studentResults = handle(async (req) => {
  const { page, limit } = req.query;
  const filter = { userId: req.student._id };
  const [rows, total] = await Promise.all([
    ExamResult.find(filter).select("submittedAt subject chapter percentage").sort({ submittedAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    ExamResult.countDocuments(filter),
  ]);
  await audit(req, { targetType: "student", targetId: req.student._id, action: "teacher_view_results" });
  return allowTeacher("results", { exams: rows.map((r) => ({ day: new Date(r.submittedAt.getTime() + 330 * 60000).toISOString().slice(0, 10), subject: r.subject || null, chapter: r.chapter || null, score: Math.round(r.percentage) })), page, limit, total });
});

// ------------------------------------------------------------ AI summaries

const render = (sections) => Object.values(sections).filter((v) => typeof v === "string").join("\n");
const SNAKE = { howTheWeekWent: "how_the_week_went", whatImproved: "what_improved", needsAttention: "needs_attention", suggestedActions: "suggested_actions" };
const summaryView = ({ digest, structured, name }) => ({
  status: digest.status,
  summary: {
    week: digest.week, language: digest.language, name, structured,
    sections: Object.fromEntries(Object.entries(digest.sections ?? {}).map(([k, v]) => [SNAKE[k] ?? k, v])),
    text: render(digest.sections ?? {}), based_on: digest.basedOn ?? [], generated_at: digest.generatedAt, source: digest.source, disclaimer_key: "ai.disclaimer",
  },
});
const failedOr = (out, res, view) => {
  if (out.failed) return res.status(502).json({ success: false, message: "The summary could not be generated", data: { ...allowTeacher("aiSummary", view(out.digest)), retry_after: out.retryAfter } });
  if (out.cooldown) return res.status(429).json({ success: false, message: "Please wait before refreshing again", data: { ...allowTeacher("aiSummary", view(out.digest)), retry_after: out.cooldown } });
  return null;
};

async function classSummary(req, force) {
  const lang = req.body?.lang ?? req.query.lang ?? "en";
  const overview = await buildClassOverview(req.teacherClass);
  const out = await ensureDigest({ kind: "teacher_class", subjectId: req.teacherClass.key, week: currentWeek(), language: lang, loadFacts: async () => classFacts(overview, label(req.teacherClass)), basedOn: ["activity_7_days", "exam_results", "class_roster"], force });
  return { out, view: (digest) => summaryView({ digest, structured: classAnalysis(overview, lang), name: label(req.teacherClass) }) };
}
async function studentSummary(req, force) {
  const lang = req.body?.lang ?? req.query.lang ?? "en";
  const detail = await buildStudentOverview(req.student, req.teacherClass);
  if (!detail) throw httpError("Student not found", 404);
  const out = await ensureDigest({ kind: "teacher_student", subjectId: req.student._id, week: currentWeek(), language: lang, loadFacts: async () => studentFacts(detail), basedOn: ["activity_7_days", "exam_results", "topic_mastery"], force });
  return { out, view: (digest) => summaryView({ digest, structured: studentSections(detail, lang), name: detail.student.name }) };
}
const summaryHandler = (build, targetOf, action, force) => handle(async (req, res) => {
  const { out, view } = await build(req, force);
  await audit(req, { targetType: "digest", targetId: targetOf(req), action });
  return failedOr(out, res, view) ?? allowTeacher("aiSummary", view(out.digest));
});
export const classAiSummary = summaryHandler(classSummary, (r) => r.teacherClass.key, "teacher_read_class_ai", false);
export const classAiRegenerate = summaryHandler(classSummary, (r) => r.teacherClass.key, "teacher_regenerate_class_ai", true);
export const studentAiSummary = summaryHandler(studentSummary, (r) => r.student._id, "teacher_read_student_ai", false);
export const studentAiRegenerate = summaryHandler(studentSummary, (r) => r.student._id, "teacher_regenerate_student_ai", true);

// ------------------------------------------------------------ doubts

export const doubts = handle(async (req) => {
  const mine = await resolveTeacherClasses(req.user._id);
  const { chapters } = await teacherContent(req.user._id);
  const scope = await doubtScope(req.user._id);
  if (req.query.class) {
    const c = mine.find((x) => x.key === req.query.class);
    if (!c) throw httpError("Class not found", 404);
    const ids = new Set(c.studentIds.map(String));
    scope.authorId = { $in: scope.authorId.$in.filter((id) => ids.has(String(id))) };
  }
  const rows = await Doubt.find(scope).sort({ createdAt: -1, _id: -1 }).limit(500).lean();
  const who = await names(rows.flatMap((d) => [d.authorId, ...(d.answers || []).map((a) => a.authorId)]));
  const items = rows.map((d) => doubtView(d, who, chapters, req.user._id));
  const flagged = (d) => d.moderation_status !== "approved";
  const match = { unanswered: (d) => !d.answered && !flagged(d), answered: (d) => d.answered && !flagged(d), flagged };
  const counts = { ...Object.fromEntries(Object.entries(match).map(([k, fn]) => [k, items.filter(fn).length])), all: items.length };
  const filter = match[req.query.status];
  const list = items.filter((d) => (!filter || filter(d)) && (!req.query.chapter || d.chapter_id === req.query.chapter));
  const p = paginate(list, req.query);
  return allowTeacher("doubts", { counts, items: p.rows, page: p.page, limit: p.limit, total: p.total });
});
export const doubt = handle(async (req) => allowTeacher("doubt", await oneDoubt(req, req.params.id)));

export const answer = handle(async (req) => {
  const row = await ownDoubt(req.user._id, req.params.id);
  if (moderateText(req.body.body).status !== "approved") throw httpError("This answer can't be posted. Please keep it about the question.", 422);
  await answerDoubt(req.user, req.params.id, req.body.body);
  await notify(row.authorId, { type: "doubt_answered", params: { title: String(row.title).slice(0, 80) }, link: "/doubts" });
  return allowTeacher("doubt", await oneDoubt(req, req.params.id));
});
export const verify = handle(async (req) => {
  const row = await ownDoubt(req.user._id, req.params.id);
  await verifyAnswer(req.user._id, req.params.id, req.body.answer_id);
  const verified = (row.answers || []).find((a) => String(a._id) === req.body.answer_id);
  if (verified) await notify(verified.authorId, { type: "doubt_verified", params: { title: String(row.title).slice(0, 80) }, link: "/doubts" });
  return allowTeacher("doubt", await oneDoubt(req, req.params.id));
});
export const flag = handle(async (req) => {
  await ownDoubt(req.user._id, req.params.id);
  await Doubt.updateOne({ _id: req.params.id }, { $set: { moderationStatus: "pending", moderationReason: `teacher: ${req.body.reason}`, moderatedBy: req.user._id, moderatedAt: new Date() } });
  return allowTeacher("doubt", await oneDoubt(req, req.params.id));
});

// ------------------------------------------------------------ quick checks

async function videoOf(teacherId, contentRef) {
  const { videos, chapters } = await teacherContent(teacherId);
  if (contentRef.type === "chapter") {
    if (!chapters.has(contentRef.id)) throw httpError("This chapter is not in your classes", 403);
    const first = [...videos.values()].find((v) => v.chapter_id === contentRef.id);
    if (!first) throw httpError("This chapter has no videos yet", 422);
    return first.id;
  }
  return contentRef.id;
}
const toOldBody = async (req) => {
  const b = req.body;
  const trigger_type = b.atSec === "end" ? "end_of_video" : "timestamp";
  const video_id = await videoOf(req.user._id, b.contentRef);
  const trigger_sec = b.atSec === "end" ? 0 : b.atSec;
  return { video_id, trigger_type, trigger_sec, prompt: b.prompt, options: b.options.map((o) => o.text), correct_answer: b.options.find((o) => o.correct).text, explanation: b.explanation, topic_tags: b.topic_tags };
};

export const checks = handle(async (req) => {
  const { chapters, videos } = await teacherContent(req.user._id);
  const rows = await QuickCheck.find({ isArchived: { $ne: true }, $or: [{ createdBy: req.user._id }, { lessonId: { $in: [...videos.keys()] } }] }).sort({ createdAt: -1, _id: -1 }).limit(300).lean();
  const stats = await Attempt.aggregate([{ $match: { quickCheckId: { $in: rows.map((r) => r._id) } } }, { $group: { _id: "$quickCheckId", attempts: { $sum: 1 }, correct: { $sum: { $cond: [{ $eq: ["$score", 100] }, 1, 0] } } } }]);
  const by = new Map(stats.map((s) => [String(s._id), s]));
  const list = rows.map((r) => checkView(r, videos.get(String(r.lessonId)), chapters, by.get(String(r._id)), req.user._id));
  const p = paginate(list, req.query);
  return allowTeacher("checks", { items: p.rows, page: p.page, limit: p.limit, total: p.total });
});
export const checkCreate = handle(async (req) => {
  const body = await toOldBody(req);
  await checkedVideo(req.user._id, body.video_id, body.trigger_type, body.trigger_sec);
  return allowTeacher("id", { id: String((await createQuickCheck(req.user._id, body))._id) });
});
export const checkUpdate = handle(async (req) => {
  const doc = await QuickCheck.findOne({ _id: req.params.id, createdBy: req.user._id, isArchived: { $ne: true } }).lean();
  if (!doc) throw httpError("Quick check not found", 404);
  const body = await toOldBody(req);
  await checkedVideo(req.user._id, body.video_id, body.trigger_type, body.trigger_sec);
  await updateQuickCheck(req.user._id, req.params.id, body, true);
  return allowTeacher("id", { id: req.params.id });
});
export const checkRemove = handle(async (req) => { await archiveQuickCheck(req.user._id, req.params.id, true); return allowTeacher("id", { id: req.params.id }); });
export const checkStats = handle(async (req) => {
  const { videos } = await teacherContent(req.user._id);
  const qc = await QuickCheck.findOne({ _id: req.params.id, isArchived: { $ne: true }, $or: [{ createdBy: req.user._id }, { lessonId: { $in: [...videos.keys()] } }] }).lean();
  if (!qc) throw httpError("Quick check not found", 404);
  const rows = await Attempt.aggregate([{ $match: { quickCheckId: qc._id } }, { $unwind: "$answers" }, { $group: { _id: "$answers.selected", count: { $sum: 1 } } }]);
  const count = new Map(rows.map((r) => [String(r._id), r.count]));
  const attempts = rows.reduce((s, r) => s + r.count, 0);
  const right = count.get(String(qc.correctAnswer)) ?? 0;
  return allowTeacher("checkStats", { id: String(qc._id), attempts, percent_correct: attempts ? Math.round((right / attempts) * 100) : null, options: qc.options.map((o) => ({ option: o, count: count.get(String(o)) ?? 0, correct: o === qc.correctAnswer })) });
});

// ------------------------------------------------------------ live sessions

const sessionView = (s, regs, now) => ({
  id: String(s._id), title: s.title, description: s.description || "", class: s.className || null, section: s.section || null, subject: s.subject || null, chapter: s.chapterSlug || null,
  scheduled_at: s.scheduledAt, duration_min: s.durationMin, join_url: s.joinUrl, registrations: regs ?? 0,
  status: s.isCancelled ? "cancelled" : s.scheduledAt.getTime() + s.durationMin * 60000 < now ? "past" : "upcoming",
});
export const liveList = handle(async (req) => {
  const filter = { createdBy: req.user._id };
  const [rows, total, mine] = await Promise.all([
    LiveSession.find(filter).select("-registeredUserIds").sort({ scheduledAt: -1, _id: -1 }).skip((req.query.page - 1) * req.query.limit).limit(req.query.limit).lean(),
    LiveSession.countDocuments(filter), resolveTeacherClasses(req.user._id),
  ]);
  const counts = await LiveRegistration.aggregate([{ $match: { session_id: { $in: rows.map((r) => r._id) }, status: "registered" } }, { $group: { _id: "$session_id", count: { $sum: 1 } } }]);
  const by = new Map(counts.map((c) => [String(c._id), c.count]));
  const now = Date.now();
  return allowTeacher("live", { classes: mine.map(classBlock), reminders: isProductionDeploy() && workersEnabled() ? "scheduled" : "off", items: rows.map((s) => sessionView(s, by.get(String(s._id)), now)), page: req.query.page, limit: req.query.limit, total });
});
export const liveCreate = handle(async (req) => {
  const fields = await liveFields(req.user._id, req.body);
  const me = await User.findById(req.user._id).select("first_name last_name name").lean();
  const session = await createSession(req.user._id, { ...req.body, chapter_slug: req.body.chapter, faculty_name: shortName(me) });
  await LiveSession.updateOne({ _id: session.id }, { $set: fields });
  return allowTeacher("id", { id: session.id });
});
export const liveUpdate = handle(async (req) => {
  const fields = await liveFields(req.user._id, req.body);
  const b = req.body;
  const r = await LiveSession.updateOne({ _id: req.params.id, createdBy: req.user._id, isCancelled: { $ne: true } }, { $set: { ...fields, title: b.title, description: b.description ?? "", chapterSlug: b.chapter, scheduledAt: new Date(b.scheduled_at), durationMin: b.duration_min, joinUrl: b.join_url } });
  if (!r.matchedCount) throw httpError("Session not found", 404);
  return allowTeacher("id", { id: req.params.id });
});
export const liveRemove = handle(async (req) => { await cancelSession(req.params.id, req.user._id); return allowTeacher("id", { id: req.params.id }); });
export const liveRegistrations = handle(async (req) => {
  const s = await LiveSession.findOne({ _id: req.params.id, createdBy: req.user._id }).select("_id").lean();
  if (!s) throw httpError("Session not found", 404);
  const filter = { session_id: s._id, status: "registered" };
  const [regs, total] = await Promise.all([LiveRegistration.find(filter).sort({ created_at: 1, _id: 1 }).skip((req.query.page - 1) * req.query.limit).limit(req.query.limit).lean(), LiveRegistration.countDocuments(filter)]);
  const who = await names(regs.map((r) => r.user_id));
  return allowTeacher("registrations", { count: total, items: regs.map((r) => ({ name: who.get(String(r.user_id)) || "Student", registered_at: r.created_at })), page: req.query.page, limit: req.query.limit, total });
});

// ------------------------------------------------------------ resources

const resourceView = (r, me) => ({ id: String(r._id), class_key: r.classKey, title: r.title, file_name: r.fileName, mime: r.mime, size_bytes: r.sizeBytes, mine: String(r.ownerId) === String(me), created_at: r.createdAt });
const assertAssigned = async (user, classKey) => {
  if (user.role === "admin") return;
  if (!(await resolveTeacherClasses(user._id)).some((c) => c.key === classKey)) throw httpError("Class not found", 404);
};
const canSee = async (user, r) => {
  if (user.role === "admin" || String(r.ownerId) === String(user._id)) return true;
  return (await resolveTeacherClasses(user._id)).some((c) => c.key === r.classKey);
};
const loadResource = async (req) => {
  const r = await TeacherResource.findOne({ _id: req.params.id, deletedAt: null }).lean();
  if (!r || !(await canSee(req.user, r))) throw httpError("Resource not found", 404);
  return r;
};

export const resourceCreate = handle(async (req) => {
  const { class_key, title } = req.body;
  await assertAssigned(req.user, class_key);
  const { mime, ext } = validateFile(req.file);
  const stored = await storeResource({ ownerId: req.user._id, buffer: req.file.buffer, mime, ext });
  const doc = await TeacherResource.create({ ownerId: req.user._id, classKey: class_key, title, fileName: safeFileName(req.file.originalname, ext), mime, sizeBytes: req.file.size, storageKey: stored.key, storageMode: stored.mode });
  return allowTeacher("resource", resourceView(doc.toObject(), req.user._id));
});
export const resourceList = handle(async (req) => {
  const mine = (await resolveTeacherClasses(req.user._id)).map((c) => c.key);
  const filter = { deletedAt: null, $or: [{ ownerId: req.user._id }, { classKey: { $in: mine } }], ...(req.query.class ? { classKey: req.query.class } : {}) };
  const [rows, total] = await Promise.all([TeacherResource.find(filter).sort({ createdAt: -1, _id: -1 }).skip((req.query.page - 1) * req.query.limit).limit(req.query.limit).lean(), TeacherResource.countDocuments(filter)]);
  return allowTeacher("resources", { items: rows.map((r) => resourceView(r, req.user._id)), page: req.query.page, limit: req.query.limit, total });
});
export const resourceReplace = handle(async (req) => {
  const old = await loadResource(req);
  if (String(old.ownerId) !== String(req.user._id) && req.user.role !== "admin") throw httpError("Resource not found", 404);
  const set = {};
  if (req.body.title) set.title = req.body.title;
  if (req.file) {
    const { mime, ext } = validateFile(req.file);
    const stored = await storeResource({ ownerId: old.ownerId, buffer: req.file.buffer, mime, ext });
    Object.assign(set, { fileName: safeFileName(req.file.originalname, ext), mime, sizeBytes: req.file.size, storageKey: stored.key, storageMode: stored.mode });
  }
  if (!Object.keys(set).length) throw httpError("Nothing to change", 422);
  return allowTeacher("resource", resourceView(await TeacherResource.findByIdAndUpdate(old._id, { $set: set }, { returnDocument: "after", lean: true }), req.user._id));
});
export const resourceRemove = handle(async (req) => {
  const old = await loadResource(req);
  if (String(old.ownerId) !== String(req.user._id) && req.user.role !== "admin") throw httpError("Resource not found", 404);
  await TeacherResource.updateOne({ _id: old._id }, { $set: { deletedAt: new Date() } });
  return allowTeacher("id", { id: String(old._id) });
});
export const resourcePreview = handle(async (req) => allowTeacher("preview", previewFor(await loadResource(req))));
export const resourceContent = handle(async (req, res) => {
  const r = await loadResource(req);
  if (r.storageMode !== "local") throw httpError("Not available", 404);
  const bytes = await readLocal(r);
  if (!bytes) throw httpError("Not available", 404);
  res.set({ "Content-Type": r.mime, "Content-Disposition": `inline; filename="${r.fileName.replace(/[^\w. -]/g, "_")}"`, "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=60" });
  res.send(bytes);
  return undefined;
});
export { MAX_BYTES };

// ------------------------------------------------------------ feedback

async function ratingRows(teacherId) {
  const { videos, chapters } = await teacherContent(teacherId);
  const ids = [...videos.keys()].map((id) => new mongoose.Types.ObjectId(id));
  const rows = await Rating.find({ master_details_id: { $in: ids }, is_archived: { $ne: true }, moderation_status: { $ne: "flagged" } })
    .select("user_id master_details_id rating_points review feed_back moderation_status updated_at created_at").sort({ updated_at: -1, _id: -1 }).limit(3000).lean();
  return { rows, videos, chapters };
}
const avg = (list) => (list.length ? Number((list.reduce((s, r) => s + r.rating_points, 0) / list.length).toFixed(2)) : null);
const when = (r) => r.updated_at || r.created_at;
const isoWeekOf = async (d) => (await import("../services/analytics/weekService.js")).isoWeek(new Date(d.getTime() + 330 * 60000).toISOString().slice(0, 10));

export const feedbackSummary = handle(async (req) => {
  const { rows } = await ratingRows(req.user._id);
  const weeks = new Map();
  for (const r of rows) if (when(r)) { const w = await isoWeekOf(when(r)); weeks.set(w, [...(weeks.get(w) ?? []), r]); }
  return allowTeacher("feedbackSummary", {
    count: rows.length, average: avg(rows),
    distribution: [5, 4, 3, 2, 1].map((stars) => ({ stars, count: rows.filter((r) => Math.round(r.rating_points) === stars).length })),
    trend: [...weeks].sort().slice(-8).map(([week, list]) => ({ week, average: avg(list), count: list.length })),
  });
});
export const feedbackVideos = handle(async (req) => {
  const { rows, videos, chapters } = await ratingRows(req.user._id);
  const by = new Map();
  for (const r of rows) by.set(String(r.master_details_id), [...(by.get(String(r.master_details_id)) ?? []), r]);
  const list = [...by].map(([id, l]) => ({ id, title: videos.get(id)?.title ?? "Video", chapter: chapters.get(videos.get(id)?.chapter_id)?.title ?? null, average: avg(l), count: l.length })).sort((a, b) => b.count - a.count || a.title.localeCompare(b.title));
  const p = paginate(list, req.query);
  return allowTeacher("feedbackVideos", { videos: p.rows, page: p.page, limit: p.limit, total: p.total });
});
export const feedbackReviews = handle(async (req) => {
  const { rows, videos } = await ratingRows(req.user._id);
  // Only moderated text leaves the server: approved reviews, and old free text that passes the filter now. No contact data.
  const textOf = (r) => {
    if (r.moderation_status === "pending") return "";
    const v = String((r.moderation_status === "approved" ? r.review : "") || r.feed_back || "").trim();
    return v && moderateText(v).status === "approved" ? v.slice(0, 500) : "";
  };
  const withText = rows.map((r) => ({ r, text: textOf(r) })).filter((x) => x.text);
  const p = paginate(withText, req.query);
  const who = await names(p.rows.map((x) => x.r.user_id));
  return allowTeacher("feedbackReviews", { reviews: p.rows.map(({ r, text }) => ({ name: who.get(String(r.user_id)) || "Student", stars: r.rating_points, text, video: videos.get(String(r.master_details_id))?.title ?? "Video", at: when(r) })), page: p.page, limit: p.limit, total: p.total });
});
