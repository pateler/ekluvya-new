// new file. GET /api/my-learning/reports/summary (MY-LEARNING-API.md §7). Read-only.
//   week:      the last 7 IST days vs. the 7 before. Minutes / finished videos come from study_days where a row exists
//              for that day, else from the profile's watch rows (seconds of the rows last updated that day).
//   subjects:  chapter completion (§1) averaged per subject.
//   strengths / needsRevision: F11 TopicMastery via analytics strengthsAndRevision (MIN_ATTEMPTS = 3).
//   exams:     the account's completed assessments (the old /report/:id source), newest first, at most 20.
//   digest:    the latest ready weekly digest written about this student (teacher_student, else parent_child).
import mongoose from "mongoose";
import Assessment from "../../models/Assessment.js";
import LearnerStat from "../../models/LearnerStat.js";
import StudyDay from "../../models/StudyDay.js";
import TopicMastery from "../../models/TopicMastery.js";
import WeeklyDigest from "../../models/WeeklyDigest.js";
import { addDays, istDay, istDayStart } from "../../lib/istDay.js";
import { countDelta } from "../analytics/deltaService.js";
import { strengthsAndRevision } from "../analytics/strengthsService.js";
import { COMPLETION_RATIO } from "../studentProgress.service.js";
import { toSeconds } from "./chapterCompletion.js";
import { chapterRows, ownerIds, watchRows } from "./overviewService.js";

export const MAX_EXAMS = 20;
const EXAM_QUERY_MS = 3000;
const EXAM_TITLES = { JEE_MAINS: "JEE Main", JEE_ADVANCED: "JEE Advanced", NEET: "NEET", EAMCET_MPC: "EAMCET (MPC)", FOUNDATION: "Foundation" };

/**
 * Pure: per-day { minutes, videos } for the 14 days ending `today`.
 * watch: [{ updated_at, watched_duration, video_duration }]; studyDays: [{ date, minutes, videosFinished }]
 */
export function dailyActivity(watch, studyDays, today) {
  const days = new Map(Array.from({ length: 14 }, (_, i) => [addDays(today, i - 13), { minutes: 0, videos: 0, seconds: 0 }]));
  for (const w of watch) {
    const d = days.get(istDay(new Date(w.updated_at)));
    if (!d) continue;
    const pos = toSeconds(w.watched_duration);
    const dur = toSeconds(w.video_duration);
    d.seconds += pos;
    if (dur > 0 && pos >= dur * COMPLETION_RATIO) d.videos += 1;
  }
  for (const d of days.values()) d.minutes = Math.round(d.seconds / 60);
  for (const s of studyDays) {
    const d = days.get(s.date);
    if (d) Object.assign(d, { minutes: Math.round(s.minutes || 0), videos: s.videosFinished || 0 });
  }
  return days;
}

/** Pure: the week block from dailyActivity output. */
export function weekBlock(days, today, stat) {
  const range = (from, to) => [...days].filter(([day]) => day >= from && day <= to).map(([, v]) => v);
  const start = addDays(today, -6);
  const cur = range(start, today);
  const prev = range(addDays(today, -13), addDays(today, -7));
  const sum = (list, k) => list.reduce((n, v) => n + v[k], 0);
  const alive = stat?.last_active_day === today || stat?.last_active_day === addDays(today, -1);
  return {
    start,
    end: today,
    studyMinutes: sum(cur, "minutes"),
    videosCompleted: sum(cur, "videos"),
    activeDays: cur.filter((v) => v.minutes > 0 || v.videos > 0).length,
    currentStreak: alive ? stat?.current_streak || 0 : 0,
    deltas: { studyMinutes: countDelta(sum(cur, "minutes"), sum(prev, "minutes")), videosCompleted: countDelta(sum(cur, "videos"), sum(prev, "videos")) },
  };
}

/** Pure: chapter completion averaged per subject (subjects in syllabus order). */
export function subjectPercents(rows) {
  const by = new Map();
  for (const r of rows) {
    const key = r.subjectRef || r.subjectTitle || "";
    const g = by.get(key) || { subjectRef: r.subjectRef || null, subjectTitle: r.subjectTitle || "Other", order: r.subjectOrder ?? 1e9, list: [] };
    g.list.push(r.percent || 0);
    by.set(key, g);
  }
  return [...by.values()]
    .sort((a, b) => a.order - b.order || a.subjectTitle.localeCompare(b.subjectTitle))
    .map((g) => ({ subjectRef: g.subjectRef, subjectTitle: g.subjectTitle, percent: Math.round(g.list.reduce((n, p) => n + p, 0) / g.list.length) }));
}

export const examItem = (a) => {
  const total = (a.correct || 0) + (a.wrong || 0) + (a.skipped || 0) || a.answers?.length || 0;
  return {
    id: String(a._id),
    title: EXAM_TITLES[a.exam] || a.exam || "Test",
    subject: a.subjects?.length === 1 ? a.subjects[0] : null,
    chapter: a.selectedChapters?.length === 1 ? a.selectedChapters[0] : null,
    score: a.correct || 0,
    total,
    percent: Math.max(0, Math.min(100, Math.round(a.scorePct || 0))),
    takenAt: a.createdAt || null,
    reportPath: `/report/${a._id}`,
  };
};

async function examsFor(userId) {
  // assessments has no userId index yet (IMPROVEMENTS.md); a time limit keeps a slow scan from blocking the page.
  const filter = { userId: new mongoose.Types.ObjectId(String(userId)), status: "completed" };
  try {
    const [rows, total] = await Promise.all([
      Assessment.find(filter).sort({ createdAt: -1 }).limit(MAX_EXAMS).select("exam subjects selectedChapters scorePct correct wrong skipped createdAt").maxTimeMS(EXAM_QUERY_MS).lean(),
      Assessment.countDocuments(filter).maxTimeMS(EXAM_QUERY_MS),
    ]);
    return { items: rows.map(examItem), total };
  } catch (error) {
    if (error?.code === 50 || /time limit|MaxTimeMS/i.test(String(error?.message))) return { items: [], total: 0 };
    throw error;
  }
}

async function digestFor(userId, language = "en") {
  const docs = await WeeklyDigest.find({ kind: { $in: ["teacher_student", "parent_child"] }, subjectId: String(userId), status: "ready" })
    .sort({ generatedAt: -1 })
    .limit(6)
    .select("kind language sections generatedAt source")
    .lean();
  const pick = docs.find((d) => d.kind === "teacher_student" && d.language === language) || docs.find((d) => d.language === language) || docs[0];
  if (!pick) return null;
  const summary = Object.values(pick.sections || {}).find((v) => typeof v === "string" && v.trim());
  return summary ? { summary: summary.trim(), generatedAt: pick.generatedAt, aiGenerated: pick.source === "ai" } : null;
}

export async function getReportSummary(ownerIn, { language = "en" } = {}, now = new Date()) {
  const owner = ownerIds(ownerIn);
  const today = istDay(now);
  const since = istDayStart(addDays(today, -13));
  const [watch, studyDays, stat, rows, topics, exams, digest] = await Promise.all([
    watchRows(owner, { updated_at: { $gte: since } }),
    StudyDay.find({ profileId: owner.profile_id || owner.user_id, date: { $gte: addDays(today, -13), $lte: today } }).select("date minutes videosFinished").lean(),
    LearnerStat.findOne(owner).lean(),
    chapterRows(ownerIn),
    TopicMastery.find(owner).select("topic subject attempts mastery chapter_id").limit(500).lean(),
    examsFor(owner.user_id),
    digestFor(owner.user_id, language),
  ]);
  const { strengths, revision } = strengthsAndRevision(topics);
  const chapterOf = new Map(topics.map((t) => [t.topic, t.chapter_id ? String(t.chapter_id) : null]));
  return {
    week: weekBlock(dailyActivity(watch, studyDays, today), today, stat),
    subjects: subjectPercents(rows),
    strengths: strengths.map((t) => ({ topic: t.title, subject: t.subject || null, mastery: t.score / 100 })),
    needsRevision: revision.map((t) => ({ topic: t.title, subject: t.subject || null, mastery: t.score / 100, chapterRef: chapterOf.get(t.title) || null })),
    exams,
    digest,
  };
}
