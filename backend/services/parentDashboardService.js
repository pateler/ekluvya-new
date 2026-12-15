// Data for the parent dashboard. Read-only. The caller has already checked the parent-child link.
// The response is built field by field (an allow-list): notes, doubts, bookmarks, tutor chats and other
// students' rows are never read into it. The only other-student figure is a class average over 5+ students.
import mongoose from "mongoose";
import ChapterProgress from "../models/ChapterProgress.js";
import ExamResult from "../models/ExamResult.js";
import LearnerStat from "../models/LearnerStat.js";
import TopicMastery from "../models/TopicMastery.js";
import User from "../models/User.js";
import Watch from "../models/WatchDurationHistoryStudio.js";
import { addDays, istDay } from "../lib/istDay.js";
import { ROLE, roleFilter } from "../lib/roles.js";
import { isProductionDeploy, mongoTarget } from "../lib/safety.js";
import { COMPLETION_RATIO } from "./studentProgress.service.js";
import { durationSeconds } from "./courseUsageReport.service.js";
import { MIN_ATTEMPTS, WEAK_BELOW } from "./weakTopicService.js";

export const MIN_COHORT = 5;
const HISTORY_DAYS = 63;
const DAY_MS = 24 * 60 * 60 * 1000;
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

const mean = (list) => (list.length ? Math.round(list.reduce((a, b) => a + b, 0) / list.length) : null);
const istHour = (date) => new Date(date.getTime() + IST_OFFSET_MS).getUTCHours();
/** Monday (YYYY-MM-DD) of the week containing an IST day. */
export const mondayOf = (day) => addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));
export const masteryLevel = (ratio) => (ratio === null ? null : ratio >= 0.75 ? "strong" : ratio >= WEAK_BELOW ? "developing" : "needs_work");

const collection = (name) => mongoose.connection.collection(name);
const titlesById = async (name, ids, projection = { title: 1 }) => {
  if (!ids.length) return new Map();
  const rows = await collection(name).find({ _id: { $in: ids } }, { projection }).toArray();
  return new Map(rows.map((r) => [String(r._id), r]));
};

// Sample records exist only in the throwaway local database (scripts/devLocal.js).
async function isSample(studentId) {
  if (isProductionDeploy() || !mongoTarget().local) return false;
  const row = await collection("users").findOne({ _id: studentId }, { projection: { is_sample: 1 } });
  return row?.is_sample === true;
}

// One row per (day, video): the furthest position saved that day (same meaning as the weekly digest).
export function dailyWatch(rows) {
  const best = new Map();
  for (const r of rows) {
    if (!r.updated_at) continue;
    const day = istDay(r.updated_at);
    const key = `${day}|${r.media_id}`;
    const seconds = Number(r.watched_duration) > 0 ? Number(r.watched_duration) : 0;
    const duration = durationSeconds(r.video_duration) || 0;
    const prev = best.get(key);
    if (!prev || seconds > prev.seconds) best.set(key, { day, media: String(r.media_id), seconds, duration });
  }
  return [...best.values()];
}

function weekOf(watch, monday, today) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i)).map((day) => {
    const seconds = watch.filter((w) => w.day === day).reduce((sum, w) => sum + w.seconds, 0);
    return { day, minutes: day > today ? null : Math.round(seconds / 60) };
  });
  const rows = watch.filter((w) => w.day >= monday && w.day <= addDays(monday, 6));
  return {
    start: monday,
    days,
    minutes: days.reduce((sum, d) => sum + (d.minutes || 0), 0),
    videos: new Set(rows.map((r) => r.media)).size,
    videos_completed: new Set(rows.filter((r) => r.duration && r.seconds >= r.duration * COMPLETION_RATIO).map((r) => r.media)).size,
  };
}

function usualStudyTime(dates) {
  if (dates.length < 3) return null;
  const hours = Array(24).fill(0);
  for (const d of dates) hours[istHour(d)] += 1;
  let from = 0;
  for (let h = 1; h < 23; h += 1) if (hours[h] + hours[h + 1] > hours[from] + hours[from + 1]) from = h;
  return { from_hour: from, to_hour: from + 2, share: Math.round(((hours[from] + hours[from + 1]) / dates.length) * 100) };
}

async function classComparison(student, since) {
  const unavailable = { available: false, min_cohort: MIN_COHORT };
  const school = String(student.school_code || "").trim();
  const cls = String(student.class || "").trim();
  if (!school || !cls) return unavailable;
  const peers = await User.find({ $and: [{ school_code: school, class: cls, is_archived: { $nin: [1, true] } }, roleFilter(ROLE.STUDENT)] })
    .select("_id")
    .lean();
  const perStudent = await ExamResult.aggregate([
    { $match: { userId: { $in: peers.map((p) => p._id) }, submittedAt: { $gte: since } } },
    { $group: { _id: "$userId", average: { $avg: "$percentage" } } },
  ]);
  const own = perStudent.find((r) => String(r._id) === String(student._id));
  if (!own || perStudent.length < MIN_COHORT) return unavailable;
  return { available: true, min_cohort: MIN_COHORT, child_average: Math.round(own.average), class_average: mean(perStudent.map((r) => r.average)) };
}

export async function buildParentDashboard(student, now = new Date()) {
  const userId = new mongoose.Types.ObjectId(String(student._id));
  const today = istDay(now);
  const monday = mondayOf(today);
  const since = new Date(now.getTime() - HISTORY_DAYS * DAY_MS);

  const [watchRows, results, progressRows, masteryRows, stats, sample] = await Promise.all([
    Watch.find({ user_id: userId, updated_at: { $gte: since, $lte: now } }).select("media_id watched_duration video_duration updated_at").lean(),
    ExamResult.find({ userId }).select("submittedAt examClass subject chapter correct totalQuestions percentage").sort({ submittedAt: -1 }).limit(100).lean(),
    ChapterProgress.find({ user_id: userId }).select("chapter_id percent_complete last_watched_at").lean(),
    TopicMastery.find({ user_id: userId, attempts: { $gt: 0 } }).select("topic chapter_id attempts mastery").lean(),
    LearnerStat.find({ user_id: userId }).select("current_streak last_active_day").lean(),
    isSample(userId),
  ]);

  const watch = dailyWatch(watchRows);
  const thisWeek = weekOf(watch, monday, today);
  const lastWeek = weekOf(watch, addDays(monday, -7), today);

  // Chapters (best progress across profiles), with subject and course names from the catalogue.
  const progress = new Map();
  for (const row of progressRows) {
    const key = String(row.chapter_id);
    const percent = Math.max(0, Math.min(100, Math.round(row.percent_complete || 0)));
    if (!progress.has(key) || percent > progress.get(key)) progress.set(key, percent);
  }
  const chapterDocs = await titlesById("chapters", progressRows.map((r) => r.chapter_id), { title: 1, subject_ids: 1, course_ids: 1 });
  const subjectDocs = await titlesById("subjects", [...chapterDocs.values()].map((c) => c.subject_ids?.[0]).filter(Boolean));
  const courseDocs = await titlesById("courses", [...chapterDocs.values()].map((c) => c.course_ids?.[0]).filter(Boolean));

  const chapters = [...progress]
    .map(([id, percent]) => {
      const doc = chapterDocs.get(id);
      if (!doc) return null;
      const topics = masteryRows.filter((t) => String(t.chapter_id) === id);
      const exams = results.filter((r) => r.chapter === doc.title);
      const ratio = topics.length
        ? topics.reduce((sum, t) => sum + t.mastery, 0) / topics.length
        : exams.length
          ? exams.reduce((sum, r) => sum + r.percentage, 0) / exams.length / 100
          : null;
      return {
        id,
        title: doc.title ?? "",
        subject: subjectDocs.get(String(doc.subject_ids?.[0]))?.title ?? "",
        percent,
        mastery: masteryLevel(ratio),
      };
    })
    .filter(Boolean)
    .sort((a, b) => b.percent - a.percent || a.title.localeCompare(b.title));

  const subjects = [...new Set(chapters.map((c) => c.subject).filter(Boolean))].map((name) => {
    const own = chapters.filter((c) => c.subject === name);
    return { name, percent: mean(own.map((c) => c.percent)), chapters: own.length };
  });

  const courseCounts = new Map();
  for (const doc of chapterDocs.values()) {
    const title = courseDocs.get(String(doc.course_ids?.[0]))?.title;
    if (title) courseCounts.set(title, (courseCounts.get(title) || 0) + 1);
  }
  const track = [...courseCounts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

  // Exam results.
  const exams = results.map((r) => ({
    day: istDay(r.submittedAt),
    chapter: r.chapter || null,
    exam_class: r.examClass ?? null,
    subject: r.subject || null,
    correct: r.correct,
    total: r.totalQuestions,
    percent: Math.round(r.percentage),
  }));
  const trend = [3, 2, 1, 0].map((ago) => {
    const start = addDays(monday, -7 * ago);
    const rows = exams.filter((e) => e.day >= start && e.day <= addDays(start, 6));
    return { start, weeks_ago: ago, average: mean(rows.map((e) => e.percent)), results: rows.length };
  });
  const monthAgo = addDays(today, -29);
  const recent = exams.filter((e) => e.day >= monthAgo);
  const averageScore = mean((recent.length ? recent : exams).map((e) => e.percent));
  const [prevWeekScore, thisWeekScore] = [trend[2].average, trend[3].average];

  const yesterday = addDays(today, -1);
  const streak = stats.reduce((max, s) => Math.max(max, s.last_active_day === today || s.last_active_day === yesterday ? s.current_streak || 0 : 0), 0);

  const weakTopics = masteryRows
    .filter((t) => t.attempts >= MIN_ATTEMPTS && t.mastery < WEAK_BELOW)
    .sort((a, b) => a.mastery - b.mastery)
    .slice(0, 5)
    .map((t) => t.topic);

  const heat = Array.from({ length: 30 }, (_, i) => addDays(today, i - 29)).map((day) => ({
    day,
    minutes: Math.round(watch.filter((w) => w.day === day).reduce((sum, w) => sum + w.seconds, 0) / 60),
  }));
  const monthStart = new Date(now.getTime() - 30 * DAY_MS);

  return {
    child: {
      id: String(student._id),
      name: [student.first_name, student.last_name].filter(Boolean).join(" "),
      first_name: student.first_name ?? null,
      class: student.class ?? null,
      track,
      sample,
    },
    overview: {
      videos_watched: thisWeek.videos,
      study_minutes: thisWeek.minutes,
      day_streak: streak,
      average_score: averageScore,
      chapters_completed: chapters.filter((c) => c.percent >= 100).length,
      delta: {
        videos_watched: lastWeek.videos || thisWeek.videos ? thisWeek.videos - lastWeek.videos : null,
        study_minutes: lastWeek.minutes || thisWeek.minutes ? thisWeek.minutes - lastWeek.minutes : null,
        average_score: prevWeekScore === null || thisWeekScore === null ? null : thisWeekScore - prevWeekScore,
      },
      weeks: { current: { start: thisWeek.start, days: thisWeek.days }, previous: { start: lastWeek.start, days: lastWeek.days } },
    },
    progress: { subjects, chapters: chapters.map(({ id, ...c }) => c) },
    results: { exams, trend },
    performance: {
      strengths: chapters.filter((c) => c.mastery === "strong").slice(0, 5).map((c) => c.title),
      needs_revision: [...new Set([...weakTopics, ...chapters.filter((c) => c.mastery === "needs_work").map((c) => c.title)])].slice(0, 5),
      comparison: await classComparison(student, new Date(now.getTime() - 90 * DAY_MS)),
      study_time: usualStudyTime(watchRows.filter((r) => r.updated_at >= monthStart).map((r) => r.updated_at)),
      activity: heat,
      active_days: heat.filter((d) => d.minutes > 0).length,
    },
  };
}
