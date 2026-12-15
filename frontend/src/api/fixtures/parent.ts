/** Sample parent dashboard (VITE_USE_FIXTURES=true in a non-production build only). Dates are relative to today. */
import type { Child, Dashboard, Mastery, Preferences, Summary } from '../parent';

const day = (ago: number) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);
const monday = (weeksAgo = 0) => day(((new Date().getDay() + 6) % 7) + weeksAgo * 7);
const week = (start: string, minutes: number[]) => ({
  start,
  days: minutes.map((m, i) => {
    const d = new Date(new Date(`${start}T00:00:00Z`).getTime() + i * 86_400_000).toISOString().slice(0, 10);
    return { day: d, minutes: d > day(0) ? null : m };
  }),
});

const chapters: [string, string, number, Mastery][] = [
  ['Mathematical Tools', 'Physics', 90, 'strong'],
  ["Newton's Laws of Motion", 'Physics', 80, 'strong'],
  ['Sets and Numbers', 'Mathematics', 75, 'developing'],
  ['Measurement and Dimensions', 'Physics', 70, 'developing'],
  ['Integers and Rational Numbers', 'Mathematics', 62, 'developing'],
  ['Kinematics - 1D', 'Physics', 60, 'developing'],
  ['Fractions and Decimals', 'Mathematics', 48, 'needs_work'],
  ['Friction', 'Physics', 45, 'needs_work'],
  ['Matter and Its States', 'Chemistry', 40, 'needs_work'],
  ['Atoms and Molecules', 'Chemistry', 22, null],
];
const exams = [
  [1, 'Heat', 7], [6, 'Friction', 5], [12, 'Mathematical Tools', 9], [18, "Newton's Laws of Motion", 8], [22, 'Kinematics - 1D', 6], [27, 'Measurement and Dimensions', 7],
] as const;
const activity = Array.from({ length: 30 }, (_, i) => ({ day: day(29 - i), minutes: [0, 3, 6, 9, 13, 17, 20, 24, 27].includes(29 - i) ? 0 : 15 + ((i * 17) % 55) }));

export const fxParentChildren: Child[] = [
  { id: 'fx-aarav', name: 'Aarav K', class: '7' },
  { id: 'fx-diya', name: 'Diya K', class: '5' },
];

export const fxDashboard = (id: string): Dashboard => {
  const child = fxParentChildren.find((c) => c.id === id) ?? fxParentChildren[0];
  return {
    child: { id: child.id, name: child.name, first_name: child.name.split(' ')[0], class: child.class, track: 'IIT JEE Foundation', sample: true },
    overview: {
      videos_watched: 5,
      study_minutes: 225,
      day_streak: 5,
      average_score: 72,
      chapters_completed: 2,
      delta: { videos_watched: 1, study_minutes: 35, average_score: 2 },
      weeks: { current: week(monday(), [25, 40, 0, 55, 30, 45, 30]), previous: week(monday(1), [20, 30, 15, 0, 45, 50, 30]) },
    },
    progress: {
      subjects: [
        { name: 'Physics', percent: 46, chapters: 5 },
        { name: 'Mathematics', percent: 62, chapters: 3 },
        { name: 'Chemistry', percent: 30, chapters: 2 },
      ],
      chapters: chapters.map(([title, subject, percent, mastery]) => ({ title, subject, percent, mastery })),
    },
    results: {
      exams: exams.map(([ago, chapter, correct]) => ({ day: day(ago), chapter, exam_class: child.class, subject: 'Physics', correct, total: 10, percent: correct * 10 })),
      trend: [61, 66, 70, 72].map((average, i) => ({ start: monday(3 - i), weeks_ago: 3 - i, average, results: i === 3 ? 2 : 1 })),
    },
    performance: {
      strengths: ['Mathematical Tools', "Newton's Laws of Motion"],
      needs_revision: ['Derived quantities', 'Unit conversion', 'Friction'],
      comparison: { available: true, min_cohort: 5, child_average: 72, class_average: 64 },
      study_time: { from_hour: 18, to_hour: 20, share: 70 },
      activity,
      active_days: activity.filter((d) => d.minutes > 0).length,
    },
  };
};

export const fxSummary = (id: string): { summary: Summary } => {
  const name = fxDashboard(id).child.first_name;
  return {
    summary: {
      week: monday(),
      language: 'en',
      sections: {
        week: `${name} studied on 6 of the last 7 days: 3 h 45 min in total, 5 videos watched and 3 finished.`,
        improved: 'Average exam score rose from 61% to 72%. Strongest so far: Mathematical Tools.',
        attention: 'Worth revising: Derived quantities, Unit conversion, Friction.',
        help: `Ask ${name} to explain one example from Derived quantities out loud.`,
      },
      based_on: ['activity_7_days', 'exam_results', 'score_trend'],
      generated_at: new Date().toISOString(),
    },
  };
};

export const fxPreferences: Preferences = {
  digest_enabled: true,
  digest_channel: 'email',
  language: 'en',
  quiet_hours: { start: '21:30', end: '07:30' },
  consents: [],
};
