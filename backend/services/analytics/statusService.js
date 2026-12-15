// Student status for the teacher dashboard. Thresholds come from config/teacherRules.js (also served by
// GET /api/teacher/v2/config/status-rules). Never active (daysAway null) counts as inactive.
import { teacherRules } from "../../config/teacherRules.js";

/** @param {{average:number|null, daysAway:number|null, weekMinutes?:number|null}} s @returns {"attention"|"excelling"|"on_track"} */
export function studentStatus({ average, daysAway, weekMinutes = null }, rules = teacherRules()) {
  const lowScore = average !== null && average !== undefined && average < rules.attention_below;
  const inactive = daysAway === null || daysAway === undefined || daysAway >= rules.inactive_days;
  const lowTime = weekMinutes !== null && weekMinutes !== undefined && weekMinutes < rules.weekly_minutes_floor;
  if (lowScore || inactive || lowTime) return "attention";
  const strong = average !== null && average !== undefined && average >= rules.excelling_from && daysAway <= rules.excelling_active_days;
  return strong ? "excelling" : "on_track";
}
