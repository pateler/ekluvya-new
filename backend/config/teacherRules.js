// Thresholds for the teacher dashboard status and the shared analytics. Env-tunable, documented in the API doc.
const num = (name, fallback) => (process.env[name] !== undefined && process.env[name] !== "" && Number.isFinite(Number(process.env[name])) ? Number(process.env[name]) : fallback);

export const MIN_COHORT = 5;

/** needs attention = average < attention_below OR inactive >= inactive_days OR weekly minutes < weekly_minutes_floor;
 *  excelling = average >= excelling_from AND active within excelling_active_days. */
export const teacherRules = () => ({
  excelling_from: num("TEACHER_EXCELLING_FROM", 85),
  attention_below: num("TEACHER_ATTENTION_BELOW", 60),
  inactive_days: num("TEACHER_INACTIVE_DAYS", 3),
  weekly_minutes_floor: num("TEACHER_WEEKLY_MINUTES_FLOOR", 30),
  excelling_active_days: 1,
});

/** Mastery label thresholds on a 0..1 ratio (F11 TopicMastery.mastery or exam percentage / 100). */
export const masteryRules = () => ({ strong_from: num("MASTERY_STRONG_FROM", 0.75), developing_from: num("MASTERY_DEVELOPING_FROM", 0.6) });

/** Digest and rate settings. */
export const digestConfig = () => ({
  regenerateCooldownMin: num("DIGEST_REGENERATE_COOLDOWN_MIN", 10),
  promptVersion: "digest-v1",
  usualTimeMinDays: num("USUAL_TIME_MIN_SESSIONS", 3),
});
