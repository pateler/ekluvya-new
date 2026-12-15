// new file. Badges with My Learning fields (MY-LEARNING-API.md §4). Wraps the F2 listBadges (unchanged) and adds
// category / remaining / percent / unit, plus the derived chapter and planner badges from config/badgeCatalog.js.
import LearnerStat from "../../models/LearnerStat.js";
import LearnerStudyPlan from "../../models/LearnerStudyPlan.js";
import { addDays, istDay } from "../../lib/istDay.js";
import { listBadges } from "../gamificationService.js";
import { BADGE_CATEGORY, BADGE_UNIT, DERIVED_BADGES } from "../../config/badgeCatalog.js";
import { chapterRows, ownerIds } from "./overviewService.js";

/** Pure: the added fields for one badge row (old fields kept as they are). */
export function withBadgeFields(b) {
  const threshold = Math.max(1, Number(b.threshold) || 1);
  const progress = Math.max(0, Math.min(threshold, Number(b.progress) || 0));
  const done = b.earned ? threshold : progress;
  return {
    ...b,
    category: threshold === 1 ? "first_steps" : BADGE_CATEGORY[b.rule] || "xp",
    remaining: b.earned ? 0 : Math.max(0, threshold - progress),
    percent: Math.max(0, Math.min(100, Math.round((done / threshold) * 100))),
    unit: BADGE_UNIT[b.rule] || "xp",
  };
}

/** Sessions with every item done, across the profile's saved plans. */
export async function planSessionsDone(ownerIn) {
  const owner = ownerIds(ownerIn);
  const plans = await LearnerStudyPlan.find({ ...owner, saved: true }).select("days.sessions.items.state").lean();
  let n = 0;
  for (const p of plans) for (const d of p.days || []) for (const s of d.sessions || []) if (s.items?.length && s.items.every((i) => i.state === "done")) n += 1;
  return n;
}

export async function badgeList(owner) {
  const [stored, rows, sessions] = await Promise.all([listBadges(owner), chapterRows(owner), planSessionsDone(owner)]);
  const values = { chapters_completed: rows.filter((r) => r.state === "completed").length, plan_sessions: sessions };
  const derived = DERIVED_BADGES.map((b) => {
    const value = values[b.rule] || 0;
    return { code: b.code, title: b.title, title_hi: b.title_hi, description: b.description, icon: b.icon, rule: b.rule, threshold: b.threshold, earned: value >= b.threshold, earned_at: null, progress: Math.min(b.threshold, value) };
  });
  return [...stored, ...derived].map(withBadgeFields);
}

/** Pure: the summary for a badge list and a stat document. */
export function badgeSummary(badges, stat, day = istDay()) {
  const earned = badges.filter((b) => b.earned).length;
  const alive = stat?.last_active_day === day || stat?.last_active_day === addDays(day, -1);
  // A stored badge can sit at 100% until the next activity awards it; prefer one that still needs work.
  const locked = badges.filter((b) => !b.earned).sort((a, b) => Number(a.percent >= 100) - Number(b.percent >= 100) || b.percent - a.percent || a.remaining - b.remaining);
  return {
    earned,
    total: badges.length,
    percent: badges.length ? Math.round((earned / badges.length) * 100) : 0,
    currentStreak: alive ? stat?.current_streak || 0 : 0,
    longestStreak: stat?.longest_streak || 0,
    next: locked[0] || null,
  };
}

export async function getBadgeSummary(owner) {
  const [badges, stat] = await Promise.all([badgeList(owner), LearnerStat.findOne(owner).lean()]);
  return badgeSummary(badges, stat);
}
