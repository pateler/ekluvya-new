// new file (F2). Streaks, daily goal, XP and badges per learner (user + profile).
// Days are IST calendar days (lib/istDay.js). applyActivity is pure (tested in tests/); the rest
// reads / writes learner_stats, badges and user_badges.
import Badge from "../models/Badge.js";
import LearnerStat from "../models/LearnerStat.js";
import UserBadge from "../models/UserBadge.js";
import { addDays, istDay } from "../lib/istDay.js";

export const XP = Object.freeze({ VIDEO_COMPLETED: 25, CHECK_CORRECT: 10, GOAL_MET: 20, PER_MINUTE: 1 });

const emptyToday = (day) => ({ day, minutes: 0, videos_completed: 0, checks_answered: 0, goal_met: false });

/**
 * Pure: the stat fields after one activity on `day`.
 * delta: { minutes, videosCompleted, checksAnswered, checksCorrect }
 * Only real learning activity (minutes > 0, a completed video or an answered check) moves the streak.
 */
export function applyActivity(stat, delta, day) {
  const current = {
    xp: stat?.xp || 0,
    current_streak: stat?.current_streak || 0,
    longest_streak: stat?.longest_streak || 0,
    last_active_day: stat?.last_active_day || null,
    daily_goal_minutes: stat?.daily_goal_minutes || 20,
    today: stat?.today?.day === day ? { ...emptyToday(day), ...stat.today } : emptyToday(day),
    goals_met_total: stat?.goals_met_total || 0,
    videos_completed_total: stat?.videos_completed_total || 0,
    checks_correct_total: stat?.checks_correct_total || 0,
  };
  const minutes = Math.max(0, Number(delta.minutes) || 0);
  const videosCompleted = Math.max(0, Number(delta.videosCompleted) || 0);
  const checksAnswered = Math.max(0, Number(delta.checksAnswered) || 0);
  const checksCorrect = Math.max(0, Math.min(checksAnswered, Number(delta.checksCorrect) || 0));
  const active = minutes > 0 || videosCompleted > 0 || checksAnswered > 0;

  const next = { ...current, today: { ...current.today } };
  next.today.minutes += minutes;
  next.today.videos_completed += videosCompleted;
  next.today.checks_answered += checksAnswered;
  next.videos_completed_total += videosCompleted;
  next.checks_correct_total += checksCorrect;
  next.xp +=
    Math.round(minutes * XP.PER_MINUTE) + videosCompleted * XP.VIDEO_COMPLETED + checksCorrect * XP.CHECK_CORRECT;

  if (active && current.last_active_day !== day) {
    next.current_streak = current.last_active_day === addDays(day, -1) ? current.current_streak + 1 : 1;
    next.last_active_day = day;
    next.longest_streak = Math.max(current.longest_streak, next.current_streak);
  }

  let goalJustMet = false;
  if (!next.today.goal_met && next.today.minutes >= next.daily_goal_minutes) {
    next.today.goal_met = true;
    next.goals_met_total += 1;
    next.xp += XP.GOAL_MET;
    goalJustMet = true;
  }
  return { next, goalJustMet };
}

// Value of each badge rule for a stat document.
const ruleValue = (stat, rule) =>
  ({
    streak_days: stat.current_streak,
    videos_completed: stat.videos_completed_total,
    goals_met: stat.goals_met_total,
    checks_correct: stat.checks_correct_total,
    xp: stat.xp,
  })[rule] ?? 0;

let badgeCache = { at: 0, list: [] };
const activeBadges = async () => {
  if (Date.now() - badgeCache.at > 5 * 60 * 1000) {
    badgeCache = { at: Date.now(), list: await Badge.find({ is_active: true }).sort({ order: 1 }).lean() };
  }
  return badgeCache.list;
};

// Awards every badge whose threshold is reached. Idempotent via the unique index on user_badges.
async function awardBadges(owner, stat) {
  const earned = [];
  for (const badge of await activeBadges()) {
    if (ruleValue(stat, badge.rule) < badge.threshold) continue;
    const result = await UserBadge.updateOne(
      { ...owner, badge_code: badge.code },
      { $setOnInsert: { ...owner, badge_code: badge.code, earned_at: new Date() } },
      { upsert: true },
    ).catch((error) => (error?.code === 11000 ? { upsertedCount: 0 } : Promise.reject(error)));
    if (result.upsertedCount) earned.push(badge);
  }
  const bonus = earned.reduce((sum, badge) => sum + (badge.xp_reward || 0), 0);
  if (bonus) await LearnerStat.updateOne(owner, { $inc: { xp: bonus } });
  return earned.map((badge) => ({ code: badge.code, title: badge.title, icon: badge.icon, xp_reward: badge.xp_reward }));
}

/**
 * Records learning activity for owner = { user_id, profile_id } and awards badges.
 * @returns {Promise<{ stat: object, goalJustMet: boolean, newBadges: object[] }>}
 */
export async function recordActivity(owner, delta, now = new Date()) {
  const day = istDay(now);
  const existing = await LearnerStat.findOne(owner).lean();
  const { next, goalJustMet } = applyActivity(existing, delta, day);
  // shortcut: read-modify-write; two progress saves in the same millisecond can drop one increment.
  // Upgrade to an aggregation-pipeline update if streak accuracy under heavy concurrency matters.
  const stat = await LearnerStat.findOneAndUpdate(owner, { $set: { ...owner, ...next } }, { upsert: true, new: true }).lean();
  const newBadges = await awardBadges(owner, stat);
  return { stat, goalJustMet, newBadges };
}

const statView = (stat, day = istDay()) => {
  const today = stat?.today?.day === day ? stat.today : emptyToday(day);
  // A streak is only "current" if the learner was active today or yesterday.
  const alive = stat?.last_active_day === day || stat?.last_active_day === addDays(day, -1);
  return {
    xp: stat?.xp || 0,
    current_streak: alive ? stat?.current_streak || 0 : 0,
    longest_streak: stat?.longest_streak || 0,
    daily_goal_minutes: stat?.daily_goal_minutes || 20,
    today: {
      minutes: today.minutes || 0,
      videos_completed: today.videos_completed || 0,
      checks_answered: today.checks_answered || 0,
      goal_met: Boolean(today.goal_met),
      goal_percent: Math.min(100, Math.round(((today.minutes || 0) / (stat?.daily_goal_minutes || 20)) * 100)),
    },
    goals_met_total: stat?.goals_met_total || 0,
    videos_completed_total: stat?.videos_completed_total || 0,
  };
};

export async function getMe(owner) {
  const [stat, badges] = await Promise.all([
    LearnerStat.findOne(owner).lean(),
    UserBadge.find(owner).sort({ earned_at: -1 }).limit(50).lean(),
  ]);
  return { stats: statView(stat), badges: badges.map((b) => ({ code: b.badge_code, earned_at: b.earned_at })) };
}

export async function setDailyGoal(owner, minutes) {
  const stat = await LearnerStat.findOneAndUpdate(
    owner,
    { $set: { ...owner, daily_goal_minutes: minutes } },
    { upsert: true, new: true, runValidators: true },
  ).lean();
  return statView(stat);
}

export async function listBadges(owner) {
  const [catalogue, earned, stat] = await Promise.all([
    activeBadges(),
    UserBadge.find(owner).select("badge_code earned_at").lean(),
    LearnerStat.findOne(owner).lean(),
  ]);
  const earnedMap = new Map(earned.map((b) => [b.badge_code, b.earned_at]));
  const view = statView(stat);
  return catalogue.map((badge) => ({
    code: badge.code,
    title: badge.title,
    title_hi: badge.title_hi || null,
    description: badge.description,
    icon: badge.icon,
    rule: badge.rule,
    threshold: badge.threshold,
    earned: earnedMap.has(badge.code),
    earned_at: earnedMap.get(badge.code) || null,
    progress: Math.min(badge.threshold, ruleValue({ ...stat, current_streak: view.current_streak }, badge.rule) || 0),
  }));
}
