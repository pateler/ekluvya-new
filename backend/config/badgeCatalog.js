// new file. My Learning badges derived on read (MY-LEARNING-API.md §4). They are never stored, never award XP and
// always have earned_at: null. The stored badges (badges + user_badges, F2) are untouched.
// rule chapters_completed: chapters whose videos are all completed (§1); rule plan_sessions: planner sessions with
// every item done, across the profile's saved plans.
export const DERIVED_BADGES = Object.freeze([
  { code: "ml_chapters_1", title: "First chapter", title_hi: "पहला अध्याय", description: "Complete every video in one chapter.", icon: "book", rule: "chapters_completed", threshold: 1, order: 50 },
  { code: "ml_chapters_5", title: "5 chapters", title_hi: "5 अध्याय", description: "Complete every video in 5 chapters.", icon: "book", rule: "chapters_completed", threshold: 5, order: 51 },
  { code: "ml_chapters_20", title: "20 chapters", title_hi: "20 अध्याय", description: "Complete every video in 20 chapters.", icon: "medal", rule: "chapters_completed", threshold: 20, order: 52 },
  { code: "ml_plan_1", title: "Plan starter", title_hi: "योजना की शुरुआत", description: "Finish one study-plan session.", icon: "calendar", rule: "plan_sessions", threshold: 1, order: 60 },
  { code: "ml_plan_10", title: "On schedule", title_hi: "समय पर", description: "Finish 10 study-plan sessions.", icon: "calendar", rule: "plan_sessions", threshold: 10, order: 61 },
  { code: "ml_plan_50", title: "Plan master", title_hi: "योजना में माहिर", description: "Finish 50 study-plan sessions.", icon: "trophy", rule: "plan_sessions", threshold: 50, order: 62 },
]);

// Category per rule; a badge with threshold 1 is a "first step" whatever its rule.
export const BADGE_CATEGORY = Object.freeze({
  streak_days: "streaks",
  videos_completed: "videos",
  chapters_completed: "chapters",
  checks_correct: "quizzes",
  goals_met: "goals",
  plan_sessions: "planner",
  xp: "xp",
});

export const BADGE_UNIT = Object.freeze({
  streak_days: "days",
  videos_completed: "videos",
  chapters_completed: "chapters",
  checks_correct: "answers",
  goals_met: "goals",
  plan_sessions: "sessions",
  xp: "xp",
});
