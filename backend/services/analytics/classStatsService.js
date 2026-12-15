// The four class stat cards. students: [{ average, status, week_minutes, last_active_day }].
import { MIN_COHORT } from "../../config/teacherRules.js";
import { mean, round } from "./scoreService.js";

export function classStats(students, today) {
  const averages = students.map((s) => s.average).filter((v) => v !== null && v !== undefined);
  return {
    class_average: round(mean(averages), 1),
    active_today: students.filter((s) => s.last_active_day === today).length,
    avg_week_minutes: round(mean(students.map((s) => s.week_minutes ?? 0))),
    needs_attention: students.filter((s) => s.status === "attention").length,
  };
}

/** Class comparison honours the cohort rule: fewer than MIN_COHORT students -> not available. */
export function cohortComparison(ownAverage, peerAverages) {
  const list = peerAverages.filter((v) => v !== null && v !== undefined);
  if (list.length < MIN_COHORT || ownAverage === null || ownAverage === undefined) return { available: false, reason: "cohort_too_small", min_cohort: MIN_COHORT };
  return { available: true, min_cohort: MIN_COHORT, child_average: Math.round(ownAverage), class_average: round(mean(list)) };
}
