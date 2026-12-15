// new file (F5). SM-2 spaced repetition (SuperMemo 2), pure and side-effect free.
// grade: 0-5 (0-2 = forgotten, 3 = hard, 4 = good, 5 = easy).
// state: { repetitions, intervalDays, easeFactor, lapses } as stored on Flashcard.
export const MAX_INTERVAL_DAYS = 365;
const DAY_MS = 24 * 60 * 60 * 1000;

export function sm2(state = {}, grade, now = new Date()) {
  const q = Math.max(0, Math.min(5, Math.round(Number(grade))));
  let repetitions = Number(state.repetitions) || 0;
  let intervalDays = Number(state.intervalDays) || 1;
  let lapses = Number(state.lapses) || 0;
  const ease = Number(state.easeFactor) || 2.5;

  if (q < 3) {
    repetitions = 0;
    intervalDays = 1;
    lapses += 1;
  } else {
    repetitions += 1;
    if (repetitions === 1) intervalDays = 1;
    else if (repetitions === 2) intervalDays = 6;
    else intervalDays = Math.round(intervalDays * ease);
  }

  const easeFactor = Math.max(1.3, Number((ease + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))).toFixed(2)));
  intervalDays = Math.min(MAX_INTERVAL_DAYS, Math.max(1, intervalDays));

  return {
    repetitions,
    intervalDays,
    easeFactor,
    lapses,
    lastGrade: q,
    lastReviewedAt: now,
    nextReviewAt: new Date(now.getTime() + intervalDays * DAY_MS),
  };
}
