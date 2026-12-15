// new file. Study planner constants (MY-LEARNING-API.md §3). Tuned here, never in the engine.
export const PLANNER = Object.freeze({
  FLASHCARD_MIN: 10, // one flashcard set per chapter
  PRACTICE_MIN: 15, // one practice exam per chapter
  FALLBACK_VIDEO_MIN: 10, // an old episode without a usable video_duration
  REVISION_MIN: 15, // one revision item per chapter on a revision day (shrinks to fit the day, never below 5)
  REVISION_MIN_FLOOR: 5,
  WEAK_MASTERY: 0.6, // TopicMastery: weak when mastery < 0.6 with at least 3 attempts (F11 rule)
  WEAK_MIN_ATTEMPTS: 3,
  MIN_HOURS: 0.5,
  MAX_HOURS: 8,
  HOURS_STEP: 0.5,
  MAX_REVISION_DAYS: 7,
  DEFAULT_REVISION_DAYS: 2,
  SPEED_FACTORS: [1, 1.25, 1.5, 1.75, 2],
  MAX_EXAM_DAYS: 365,
  DRAFT_TTL_DAYS: 7,
  MAX_SUBJECTS: 50,
  MAX_CHAPTERS: 500,
  ON_TRACK_MARGIN: 1.1,
});

export const plannerLimits = () => ({
  minHours: PLANNER.MIN_HOURS,
  maxHours: PLANNER.MAX_HOURS,
  step: PLANNER.HOURS_STEP,
  maxRevisionDays: PLANNER.MAX_REVISION_DAYS,
  speedFactors: [...PLANNER.SPEED_FACTORS],
  maxExamDays: PLANNER.MAX_EXAM_DAYS,
});
