// Day streak. Same meaning as the header streak (F2 LearnerStat): a streak counts only while the last active day is
// today or yesterday. `days` are IST "YYYY-MM-DD" strings of active days.
import { addDays } from "../../lib/istDay.js";

export function currentStreak(days, today) {
  const set = new Set(days);
  let cursor = set.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (set.has(cursor)) { n += 1; cursor = addDays(cursor, -1); }
  return n;
}

/** From a stored LearnerStat row ({ current_streak, last_active_day }): the value the header shows. */
export const streakFromStat = (stat, today) => (stat && (stat.last_active_day === today || stat.last_active_day === addDays(today, -1)) ? stat.current_streak || 0 : 0);
