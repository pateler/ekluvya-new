// Read-only figures for the teacher dashboard. The caller has already scoped the students
// (services/teacherScope.js, requireStudentAccess). Output is built field by field: no contact
// details, notes, bookmarks, doubts or tutor chats are read into it.
import mongoose from "mongoose";
import ChapterProgress from "../models/ChapterProgress.js";
import ExamResult from "../models/ExamResult.js";
import LearnerStat from "../models/LearnerStat.js";
import TopicMastery from "../models/TopicMastery.js";
import User from "../models/User.js";
import MasterDetail from "../models/MasterDetail.js";
import Episode from "../models/ShoSeriesEpisode.js";
import Watch from "../models/WatchDurationHistoryStudio.js";
import { addDays, daysBetween, istDay } from "../lib/istDay.js";
import { isProductionDeploy, mongoTarget } from "../lib/safety.js";
import { dailyWatch, MIN_COHORT } from "./parentDashboardService.js";
import { COMPLETION_RATIO } from "./studentProgress.service.js";
import { MIN_ATTEMPTS, WEAK_BELOW } from "./weakTopicService.js";
import { scopeChapters, shortName, titleOf } from "./teacherScope.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const HISTORY_DAYS = 63;
const EXAM_DAYS = 180;

const num = (name, fallback) => (Number.isFinite(Number(process.env[name])) && process.env[name] ? Number(process.env[name]) : fallback);
export const statusRules = () => ({
  excelling_from: num("TEACHER_EXCELLING_FROM", 85),
  attention_below: num("TEACHER_ATTENTION_BELOW", 60),
  inactive_days: num("TEACHER_INACTIVE_DAYS", 3),
});
export const weakBelowScore = () => statusRules().attention_below;

/** average may be null (no tests yet); daysAway null means never active. */
export function classify({ average, daysAway }, rules = statusRules()) {
  if ((average !== null && average < rules.attention_below) || daysAway === null || daysAway >= rules.inactive_days) return "attention";
  return average !== null && average >= rules.excelling_from ? "excelling" : "on_track";
}

const mean = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null);
const round = (value, places = 0) => (value === null ? null : Number(value.toFixed(places)));
const groupBy = (rows, key) => {
  const map = new Map();
  for (const row of rows) {
    const k = String(row[key]);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(row);
  }
  return map;
};
const bySubject = (exams) =>
  [...groupBy(exams.filter((e) => e.subject), "subject")].map(([name, rows]) => ({ name, average: round(mean(rows.map((r) => r.percentage))) }));

// Subject (and chapter title) of each watched video: episode -> series -> chapter -> subject.
async function videoTopics(mediaIds) {
  const out = new Map();
  if (!mediaIds.length) return out;
  const ids = mediaIds.map((id) => new mongoose.Types.ObjectId(id));
  const episodes = await Episode.find({ _id: { $in: ids } }).select("master_details_id").lean();
  const masterOf = new Map(episodes.map((e) => [String(e._id), String(e.master_details_id)]));
  const masters = await MasterDetail.collection
    .find({ _id: { $in: [...ids, ...episodes.map((e) => e.master_details_id).filter(Boolean)] } }, { projection: { chapter: 1 } })
    .toArray();
  const chapterOfMaster = new Map(masters.map((m) => [String(m._id), m.chapter]));
  const chapterIds = [...chapterOfMaster.values()].filter(Boolean);
  const chapters = chapterIds.length
    ? await mongoose.connection.collection("chapters").find({ _id: { $in: chapterIds } }, { projection: { title: 1, subject_ids: 1 } }).toArray()
    : [];
  const subjectIds = chapters.map((c) => c.subject_ids?.[0]).filter(Boolean);
  const subjects = subjectIds.length
    ? await mongoose.connection.collection("subjects").find({ _id: { $in: subjectIds } }, { projection: { title: 1 } }).toArray()
    : [];
  const subjectName = new Map(subjects.map((s) => [String(s._id), titleOf(s.title)]));
  const chapterInfo = new Map(chapters.map((c) => [String(c._id), { chapter_id: String(c._id), chapter: titleOf(c.title), subject: subjectName.get(String(c.subject_ids?.[0])) ?? "" }]));
  for (const id of mediaIds) {
    const info = chapterInfo.get(String(chapterOfMaster.get(masterOf.get(id) ?? id)));
    if (info) out.set(id, info);
  }
  return out;
}

async function isSampleSet(studentIds) {
  if (isProductionDeploy() || !mongoTarget().local || !studentIds.length) return false;
  return Boolean(await mongoose.connection.collection("users").findOne({ _id: { $in: studentIds }, is_sample: true }, { projection: { _id: 1 } }));
}

/** Everything about a set of students, one entry each. `chapters` is the class syllabus. */
export async function loadStudents(studentIds, chapters, now = new Date()) {
  const today = istDay(now);
  const since = new Date(now.getTime() - HISTORY_DAYS * DAY_MS);
  const [users, watchRows, exams, progress, stats] = await Promise.all([
    User.find({ _id: { $in: studentIds } }).select("first_name last_name name class section").lean(),
    Watch.find({ user_id: { $in: studentIds }, updated_at: { $gte: since, $lte: now } }).select("user_id media_id watched_duration video_duration updated_at").lean(),
    ExamResult.find({ userId: { $in: studentIds }, submittedAt: { $gte: new Date(now.getTime() - EXAM_DAYS * DAY_MS) } })
      .select("userId submittedAt subject chapter percentage")
      .sort({ submittedAt: 1 })
      .lean(),
    ChapterProgress.find({ user_id: { $in: studentIds } }).select("user_id chapter_id percent_complete created_at last_watched_at").lean(),
    LearnerStat.find({ user_id: { $in: studentIds } }).select("user_id current_streak last_active_day").lean(),
  ]);
  const topics = await videoTopics([...new Set(watchRows.map((r) => String(r.media_id)))]);
  const watchBy = groupBy(watchRows, "user_id");
  const examBy = groupBy(exams, "userId");
  const progressBy = groupBy(progress, "user_id");
  const statBy = groupBy(stats, "user_id");
  const yesterday = addDays(today, -1);
  const weekStart = addDays(today, -6);
  const prevStart = addDays(today, -13);

  return users.map((user) => {
    const id = String(user._id);
    const rows = watchBy.get(id) ?? [];
    const daily = dailyWatch(rows);
    const own = examBy.get(id) ?? [];
    const best = new Map();
    for (const p of progressBy.get(id) ?? []) {
      const key = String(p.chapter_id);
      best.set(key, Math.max(best.get(key) ?? 0, Math.min(100, Math.max(0, p.percent_complete || 0))));
    }
    const lastDay = [...rows.map((r) => r.updated_at), ...own.map((e) => e.submittedAt)]
      .filter(Boolean)
      .reduce((max, d) => (istDay(d) > max ? istDay(d) : max), "");
    const week = daily.filter((w) => w.day >= weekStart && w.day <= today);
    const bySubjectSeconds = new Map();
    for (const w of week) {
      const subject = topics.get(w.media)?.subject;
      if (subject) bySubjectSeconds.set(subject, (bySubjectSeconds.get(subject) ?? 0) + w.seconds);
    }
    const focus = [...bySubjectSeconds].sort((a, b) => b[1] - a[1])[0];
    const syllabus = [...chapters.keys()];
    const average = round(mean(own.map((e) => e.percentage)));
    const daysAway = lastDay ? daysBetween(lastDay, today) : null;
    const minutes = (list) => Math.round(list.reduce((sum, w) => sum + w.seconds, 0) / 60);
    return {
      id,
      name: shortName(user),
      class: user.class ?? null,
      section: user.section ?? null,
      average,
      subjects: bySubject(own),
      syllabus: syllabus.length ? Math.round(syllabus.reduce((sum, c) => sum + (best.get(c) ?? 0), 0) / syllabus.length) : null,
      chapters_completed: syllabus.filter((c) => (best.get(c) ?? 0) >= 100).length,
      chapters_total: syllabus.length,
      streak: (statBy.get(id) ?? []).reduce((max, s) => Math.max(max, s.last_active_day === today || s.last_active_day === yesterday ? s.current_streak || 0 : 0), 0),
      last_active_day: lastDay || null,
      days_away: daysAway,
      week_minutes: minutes(week),
      prev_week_minutes: minutes(daily.filter((w) => w.day >= prevStart && w.day < weekStart)),
      active_week_ago: daily.some((w) => w.day === addDays(today, -7)),
      focus: focus ? { subject: focus[0], minutes: Math.round(focus[1] / 60) } : null,
      status: classify({ average, daysAway }),
      exams: own,
      watch: daily,
      watchRows: rows,
      progress: best,
      topics,
    };
  });
}

const publicRow = (s) => ({
  id: s.id,
  name: s.name,
  class: s.class,
  section: s.section,
  average: s.average,
  subjects: s.subjects,
  syllabus: s.syllabus,
  streak: s.streak,
  last_active_day: s.last_active_day,
  days_away: s.days_away,
  week_minutes: s.week_minutes,
  focus: s.focus,
  status: s.status,
});

export async function buildClassOverview(selected, now = new Date()) {
  const chapters = await scopeChapters([selected]);
  const students = await loadStudents(selected.studentIds, chapters, now);
  const today = istDay(now);
  const weekStart = addDays(today, -6);
  const scoreBetween = (from, to) => {
    const per = students
      .map((s) => mean(s.exams.filter((e) => istDay(e.submittedAt) >= from && istDay(e.submittedAt) <= to).map((e) => e.percentage)))
      .filter((v) => v !== null);
    return mean(per);
  };
  const current = scoreBetween(weekStart, today);
  const previous = scoreBetween(addDays(today, -13), addDays(today, -7));
  const averages = students.map((s) => s.average).filter((v) => v !== null);
  const activeToday = students.filter((s) => s.last_active_day === today).length;
  const weekMinutes = round(mean(students.map((s) => s.week_minutes)));
  const prevMinutes = round(mean(students.map((s) => s.prev_week_minutes)));
  return {
    rules: statusRules(),
    sample: await isSampleSet(selected.studentIds),
    today,
    subjects: [...new Set(students.flatMap((s) => s.subjects.map((x) => x.name)))].sort(),
    stats: {
      class_average: round(mean(averages), 1),
      needs_attention: students.filter((s) => s.status === "attention").length,
      avg_week_minutes: weekMinutes,
      active_today: activeToday,
      delta: {
        class_average: current === null || previous === null ? null : round(current - previous, 1),
        avg_week_minutes: weekMinutes === null || (!weekMinutes && !prevMinutes) ? null : weekMinutes - prevMinutes,
        active_today: students.some((s) => s.active_week_ago) ? activeToday - students.filter((s) => s.active_week_ago).length : null,
      },
    },
    students: students.map(publicRow).sort((a, b) => (b.average ?? -1) - (a.average ?? -1) || a.name.localeCompare(b.name)),
  };
}

function recentActivity(student, mastery, now) {
  const items = [];
  const seen = new Set();
  for (const r of [...student.watchRows].sort((a, b) => b.updated_at - a.updated_at)) {
    const info = student.topics.get(String(r.media_id));
    const key = `${istDay(r.updated_at)}|${info?.chapter_id ?? r.media_id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({ type: "watched", at: r.updated_at, subject: info?.subject || null, chapter: info?.chapter || null });
    if (items.length >= 8) break;
  }
  for (const e of student.exams.slice(-8)) items.push({ type: "test", at: e.submittedAt, subject: e.subject || null, chapter: e.chapter || null, score: Math.round(e.percentage) });
  for (const t of mastery) if (t.last_attempt_at) items.push({ type: "practice", at: t.last_attempt_at, subject: t.subject || null, chapter: t.topic });
  return items.filter((i) => i.at && i.at <= now).sort((a, b) => b.at - a.at).slice(0, 8);
}

/** `classStudentIds` = the teacher's class that holds this student (for the class average only). */
export async function buildStudentOverview(student, selected, now = new Date()) {
  const chapters = await scopeChapters([selected]);
  const everyone = await loadStudents(selected.studentIds, chapters, now);
  const own = everyone.find((s) => s.id === String(student._id));
  if (!own) return null;
  const today = istDay(now);
  const mastery = await TopicMastery.find({ user_id: new mongoose.Types.ObjectId(own.id), attempts: { $gt: 0 } })
    .select("topic subject chapter_id attempts mastery last_attempt_at")
    .lean();

  const subjects = own.subjects.map(({ name, average }) => {
    const peers = everyone.map((s) => s.subjects.find((x) => x.name === name)?.average).filter((v) => v !== undefined);
    return { name, average, class_average: peers.length >= MIN_COHORT ? round(mean(peers), 1) : null };
  });
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6)).map((day) => ({
    day,
    minutes: Math.round(own.watch.filter((w) => w.day === day).reduce((sum, w) => sum + w.seconds, 0) / 60),
  }));
  const chapterByTitle = new Map([...chapters.values()].map((c) => [c.title, c.id]));
  const weak = mastery
    .filter((t) => t.attempts >= MIN_ATTEMPTS && t.mastery < WEAK_BELOW)
    .sort((a, b) => a.mastery - b.mastery)
    .slice(0, 5)
    .map((t) => ({
      title: t.topic,
      subject: t.subject || chapters.get(String(t.chapter_id))?.subject || "",
      score: Math.round(t.mastery * 100),
      chapter_id: t.chapter_id && chapters.has(String(t.chapter_id)) ? String(t.chapter_id) : chapterByTitle.get(t.topic) ?? null,
    }));
  const videosWatched = new Set(own.watch.filter((w) => w.day >= addDays(today, -6)).map((w) => w.media));
  const completed = own.watch.filter((w) => w.day >= addDays(today, -6) && w.duration && w.seconds >= w.duration * COMPLETION_RATIO);

  return {
    rules: statusRules(),
    sample: await isSampleSet(selected.studentIds),
    today,
    student: { ...publicRow(own), school_class: selected.class, school_section: selected.section, class_key: selected.key },
    stats: {
      average: own.average,
      syllabus: own.syllabus,
      streak: own.streak,
      week_minutes: own.week_minutes,
      prev_week_minutes: own.prev_week_minutes,
      chapters_completed: own.chapters_completed,
      chapters_total: own.chapters_total,
      videos_watched: videosWatched.size,
      videos_completed: new Set(completed.map((w) => w.media)).size,
      active_days: week.filter((d) => d.minutes > 0).length,
    },
    min_cohort: MIN_COHORT,
    subjects,
    exams: [...own.exams].reverse().slice(0, 50).map((e) => ({ day: istDay(e.submittedAt), subject: e.subject || null, chapter: e.chapter || null, score: Math.round(e.percentage) })),
    week,
    strengths: mastery
      .filter((t) => t.attempts >= MIN_ATTEMPTS && t.mastery >= 0.75)
      .sort((a, b) => b.mastery - a.mastery)
      .slice(0, 4)
      .map((t) => ({ title: t.topic, subject: t.subject || "", score: Math.round(t.mastery * 100) })),
    revision: weak,
    activity: recentActivity(own, mastery, now),
  };
}
