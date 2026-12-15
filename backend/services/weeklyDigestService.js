// new file (F14). Weekly learning digest for a student (all profiles of the account)
// and school-level analytics. Read-only; callers decide who may see which students
// (requireStudentAccess / school scoping in the controllers). Only names, class and section are
// returned about students, never phone or e-mail.
import mongoose from "mongoose";
import LearnerStat from "../models/LearnerStat.js";
import TopicMastery from "../models/TopicMastery.js";
import User from "../models/User.js";
import UserBadge from "../models/UserBadge.js";
import Watch from "../models/WatchDurationHistoryStudio.js";
import { Attempt } from "../models/Learning.js";
import { COMPLETION_RATIO } from "./studentProgress.service.js";
import { durationSeconds } from "./courseUsageReport.service.js";
import { addDays, istDay } from "../lib/istDay.js";
import { MIN_ATTEMPTS, WEAK_BELOW } from "./weakTopicService.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const toIds = (ids) => ids.map((id) => new mongoose.Types.ObjectId(String(id)));

// Watched / completed videos per student in [from, to).
async function watchStats(studentIds, from, to) {
  const rows = await Watch.aggregate([
    { $match: { user_id: { $in: studentIds }, updated_at: { $gte: from, $lt: to } } },
    { $set: { pos: { $convert: { input: "$watched_duration", to: "double", onError: 0, onNull: 0 } } } },
    { $group: { _id: { u: "$user_id", m: "$media_id" }, pos: { $max: "$pos" }, dur: { $max: "$video_duration" }, last: { $max: "$updated_at" } } },
    {
      $group: {
        _id: "$_id.u",
        watched: { $sum: 1 },
        // Saved playback position per video (same meaning as the parent view's watch time).
        seconds: { $sum: "$pos" },
        last: { $max: "$last" },
        videos: { $push: { pos: "$pos", dur: "$dur" } },
      },
    },
  ]);
  // video_duration is stored as seconds or HH:MM:SS, so completion is worked out here, not in the pipeline.
  for (const r of rows) {
    r.completed = r.videos.filter((v) => durationSeconds(v.dur) && v.pos >= durationSeconds(v.dur) * COMPLETION_RATIO).length;
    delete r.videos;
  }
  return new Map(rows.map((r) => [String(r._id), r]));
}

async function checkStats(studentIds, from, to) {
  const rows = await Attempt.aggregate([
    { $match: { userId: { $in: studentIds }, mode: "quick_check", createdAt: { $gte: from, $lt: to } } },
    { $group: { _id: "$userId", answered: { $sum: 1 }, correct: { $sum: { $cond: [{ $eq: ["$score", 100] }, 1, 0] } } } },
  ]);
  return new Map(rows.map((r) => [String(r._id), r]));
}

async function streakStats(studentIds, today) {
  const rows = await LearnerStat.find({ user_id: { $in: studentIds } }).select("user_id xp current_streak last_active_day videos_completed_total").lean();
  const yesterday = addDays(today, -1);
  const out = new Map();
  for (const r of rows) {
    const key = String(r.user_id);
    const alive = r.last_active_day === today || r.last_active_day === yesterday;
    const prev = out.get(key) || { xp: 0, streak: 0, last_active_day: null, videos_completed_total: 0 };
    out.set(key, {
      xp: prev.xp + (r.xp || 0),
      streak: Math.max(prev.streak, alive ? r.current_streak || 0 : 0),
      last_active_day: [prev.last_active_day, r.last_active_day].filter(Boolean).sort().pop() || null,
      videos_completed_total: prev.videos_completed_total + (r.videos_completed_total || 0),
    });
  }
  return out;
}

/** Digest for one student over the 7 days before `now`. */
// Minutes per IST day for one student over the 7 days ending today (oldest first). Like the rest of this
// report, a video counts the furthest saved position reached that day.
async function minutesByDay(studentId, now) {
  const today = istDay(now);
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const rows = await Watch.aggregate([
    { $match: { user_id: studentId, updated_at: { $gte: new Date(now.getTime() - 8 * DAY_MS), $lte: now } } },
    {
      $set: {
        pos: { $convert: { input: "$watched_duration", to: "double", onError: 0, onNull: 0 } },
        day: { $dateToString: { format: "%Y-%m-%d", date: "$updated_at", timezone: "Asia/Kolkata" } },
      },
    },
    { $group: { _id: { d: "$day", m: "$media_id" }, pos: { $max: "$pos" } } },
    { $group: { _id: "$_id.d", seconds: { $sum: "$pos" } } },
  ]);
  const byDay = new Map(rows.map((r) => [r._id, r.seconds]));
  return days.map((day) => ({ day, minutes: Math.round((byDay.get(day) || 0) / 60) }));
}

export async function buildWeeklyDigest(student, now = new Date()) {
  const to = now;
  const from = new Date(now.getTime() - 7 * DAY_MS);
  const ids = toIds([student._id]);
  const key = String(student._id);
  const [watch, checks, streaks, weak, badges, perDay, goalRow] = await Promise.all([
    watchStats(ids, from, to),
    checkStats(ids, from, to),
    streakStats(ids, istDay(now)),
    TopicMastery.find({ user_id: ids[0], attempts: { $gte: MIN_ATTEMPTS }, mastery: { $lt: WEAK_BELOW } }).sort({ mastery: 1 }).limit(3).lean(),
    UserBadge.find({ user_id: ids[0], earned_at: { $gte: from, $lt: to } }).select("badge_code earned_at").lean(),
    minutesByDay(ids[0], now),
    LearnerStat.findOne({ user_id: ids[0] }).sort({ updated_at: -1 }).select("daily_goal_minutes").lean(),
  ]);
  const dailyGoal = goalRow?.daily_goal_minutes || 20;
  const w = watch.get(key) || { watched: 0, completed: 0 };
  const c = checks.get(key) || { answered: 0, correct: 0 };
  const s = streaks.get(key) || { xp: 0, streak: 0 };
  const name = [student.first_name, student.last_name].filter(Boolean).join(" ") || "Your child";
  const accuracy = c.answered ? Math.round((c.correct / c.answered) * 100) : null;

  const summary = [
    `${name} watched ${w.watched} video(s) this week and finished ${w.completed}.`,
    c.answered ? `Quick checks: ${c.correct}/${c.answered} correct (${accuracy}%).` : "No quick checks answered this week.",
    s.streak ? `Current streak: ${s.streak} day(s).` : "",
    weak.length ? `Worth revising: ${weak.map((t) => t.topic).join(", ")}.` : "",
  ]
    .filter(Boolean)
    .join(" ");

  return {
    student: { id: key, name, class: student.class ?? null, section: student.section ?? null },
    period: { from: from.toISOString(), to: to.toISOString() },
    videos_watched: w.watched,
    videos_completed: w.completed,
    watch_minutes: perDay.reduce((sum, d) => sum + d.minutes, 0),
    minutes_by_day: perDay,
    daily_goal_minutes: dailyGoal,
    goals_met: perDay.filter((d) => d.minutes >= dailyGoal).length,
    quick_checks_answered: c.answered,
    quick_checks_correct: c.correct,
    quick_check_accuracy: accuracy,
    current_streak: s.streak,
    xp_total: s.xp,
    weak_topics: weak.map((t) => ({ topic: t.topic, mastery_percent: Math.round(t.mastery * 100) })),
    badges_earned: badges.map((b) => ({ code: b.badge_code, earned_at: b.earned_at })),
    summary_text: summary,
  };
}

/**
 * School analytics over the given student ids for the last `days` days.
 * @returns {Promise<{ totals: object, students: object[] }>}
 */
export async function buildSchoolAnalytics(studentIds, { days = 7, now = new Date() } = {}) {
  const ids = toIds(studentIds);
  const from = new Date(now.getTime() - days * DAY_MS);
  const [students, watch, checks, streaks] = await Promise.all([
    User.find({ _id: { $in: ids } }).select("first_name last_name class section").lean(),
    watchStats(ids, from, now),
    checkStats(ids, from, now),
    streakStats(ids, istDay(now)),
  ]);

  const rows = students.map((u) => {
    const key = String(u._id);
    const w = watch.get(key) || { watched: 0, completed: 0, seconds: 0, last: null };
    const c = checks.get(key) || { answered: 0, correct: 0 };
    const s = streaks.get(key) || { streak: 0, xp: 0 };
    return {
      id: key,
      name: [u.first_name, u.last_name].filter(Boolean).join(" "),
      class: u.class ?? null,
      section: u.section ?? null,
      active: w.watched > 0 || c.answered > 0,
      watch_minutes: Math.round((w.seconds || 0) / 60),
      last_active: w.last ?? null,
      videos_watched: w.watched,
      videos_completed: w.completed,
      quick_checks_answered: c.answered,
      quick_check_accuracy: c.answered ? Math.round((c.correct / c.answered) * 100) : null,
      current_streak: s.streak,
    };
  });

  const answered = rows.reduce((sum, r) => sum + r.quick_checks_answered, 0);
  const correct = [...checks.values()].reduce((sum, r) => sum + r.correct, 0);
  return {
    period_days: days,
    totals: {
      students: rows.length,
      active_students: rows.filter((r) => r.active).length,
      videos_completed: rows.reduce((sum, r) => sum + r.videos_completed, 0),
      watch_minutes: rows.reduce((sum, r) => sum + r.watch_minutes, 0),
      quick_checks_answered: answered,
      quick_check_accuracy: answered ? Math.round((correct / answered) * 100) : null,
    },
    students: rows.sort((a, b) => b.videos_completed - a.videos_completed),
  };
}

// CSV cell: quoted, and a leading = + - @ is neutralised so spreadsheets don't run it as a formula.
const cell = (value) => {
  const text = value === null || value === undefined ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
};

export const analyticsCsv = (analytics) =>
  [
    ["Name", "Class", "Section", "Active", "Videos watched", "Videos completed", "Quick checks", "Accuracy %", "Streak"].map(cell).join(","),
    ...analytics.students.map((r) =>
      [r.name, r.class, r.section, r.active ? "yes" : "no", r.videos_watched, r.videos_completed, r.quick_checks_answered, r.quick_check_accuracy, r.current_streak]
        .map(cell)
        .join(","),
    ),
  ].join("\r\n");
