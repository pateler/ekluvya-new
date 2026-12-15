// Turns the existing dashboard builders into the facts a digest may use (services/ai/digestService.js buildPayload).
import { istDay } from "../lib/istDay.js";
import { isoWeek } from "./analytics/weekService.js";
import { averageScore } from "./analytics/scoreService.js";
import { classAnalysis } from "./teacherSummaryService.js";

export const currentWeek = (now = new Date()) => isoWeek(istDay(now));

const sumMinutes = (days) => days.reduce((s, d) => s + (d.minutes || 0), 0);

export function parentFacts(board) {
  const o = board.overview;
  const prevMinutes = sumMinutes(o.weeks.previous.days);
  const trend = board.results.trend;
  return {
    name: board.child.first_name || "Your child",
    minutes: o.study_minutes, prevMinutes,
    videos: o.videos_watched, prevVideos: o.delta.videos_watched === null ? null : o.videos_watched - o.delta.videos_watched,
    average: trend.at(-1)?.average ?? null, prevAverage: trend.at(-2)?.average ?? null,
    activeDays: o.weeks.current.days.filter((d) => (d.minutes || 0) > 0).length, streak: o.day_streak,
    strengths: board.performance.strengths, revision: board.performance.needs_revision,
  };
}

export function studentFacts(detail) {
  const s = detail.student;
  const days = (n) => detail.exams.filter((e) => e.day >= n);
  const thisWeek = days(new Date(Date.parse(`${detail.today}T00:00:00Z`) - 6 * 86400000).toISOString().slice(0, 10)).map((e) => ({ percent: e.score }));
  const prevFrom = new Date(Date.parse(`${detail.today}T00:00:00Z`) - 13 * 86400000).toISOString().slice(0, 10);
  const prevTo = new Date(Date.parse(`${detail.today}T00:00:00Z`) - 7 * 86400000).toISOString().slice(0, 10);
  const prev = detail.exams.filter((e) => e.day >= prevFrom && e.day <= prevTo).map((e) => ({ percent: e.score }));
  return {
    name: s.name, minutes: detail.stats.week_minutes, prevMinutes: detail.stats.prev_week_minutes,
    videos: detail.stats.videos_watched, prevVideos: null,
    average: averageScore(thisWeek), prevAverage: averageScore(prev),
    activeDays: detail.stats.active_days, streak: detail.stats.streak,
    strengths: detail.strengths.map((t) => t.title), revision: detail.revision.map((t) => t.title),
  };
}

export function classFacts(overview, label) {
  const a = classAnalysis(overview, "en");
  const st = overview.stats;
  return {
    name: label, students: overview.students.length, needsAttention: st.needs_attention, activeToday: st.active_today,
    minutes: st.avg_week_minutes, prevMinutes: st.delta.avg_week_minutes === null ? null : st.avg_week_minutes - st.delta.avg_week_minutes,
    average: st.class_average === null ? null : Math.round(st.class_average), prevAverage: st.class_average === null || st.delta.class_average === null ? null : Math.round(st.class_average - st.delta.class_average),
    strengths: [], revision: a.weak.map((w) => w.subject),
    mentors: a.mentors.map((m) => m.name), priority: a.priority.map((p) => p.name),
  };
}
