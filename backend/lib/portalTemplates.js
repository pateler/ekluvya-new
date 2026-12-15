// Allow-list templates (lib/fieldAllowList.js) for every parent and teacher v2 response. Deny by default:
// a field that is not named here never leaves the server.
import { allowList } from "./fieldAllowList.js";

const week = { start: true, days: [{ day: true, minutes: true }] };
const comparison = { available: true, reason: true, min_cohort: true, child_average: true, class_average: true };
const studentRow = { id: true, name: true, class: true, section: true, average: true, subjects: [{ name: true, average: true }], syllabus: true, streak: true, last_active_day: true, days_away: true, week_minutes: true, focus: { subject: true, minutes: true }, status: true };
const classRef = { key: true, school_code: true, class: true, section: true, student_count: true };
const digest = { week: true, language: true, status: true, sections: { "*": true }, based_on: true, generated_at: true, source: true, disclaimer_key: true };
const page = { page: true, limit: true, total: true };

export const parentTemplates = {
  children: { children: [{ id: true, name: true, class: true, track: true, avatar_initial: true, last_active: true }] },
  link: { already_linked: true, child: { id: true, name: true } },
  overview: {
    child: { id: true, name: true, first_name: true, class: true, track: true, sample: true },
    stats: { videos_watched: true, study_minutes: true, day_streak: true, average_score: true, chapters_completed: true },
    delta: { videos_watched: true, study_minutes: true, average_score: true },
    weeks: { current: week, previous: week },
  },
  progress: { subjects: [{ name: true, percent: true, chapters: true }], chapters: [{ title: true, subject: true, percent: true, mastery: true }], filters: { subjects: [true] }, ...page },
  results: { exams: [{ day: true, chapter: true, exam_class: true, subject: true, correct: true, total: true, percent: true }], trend: [{ start: true, weeks_ago: true, average: true, results: true }], based_on: true, subjects: [true], ...page },
  performance: {
    strengths: [true], needs_revision: [true], comparison, study_time: { from_hour: true, to_hour: true, share: true },
    heatmap: [{ day: true, minutes: true, level: true }], active_days: true,
  },
  digest: { digest, retry_after: true },
  settings: { digest_enabled: true, digest_channel: true, channels: [true], language: true, quiet_hours: { start: true, end: true }, consents: [{ student_id: true, granted: true, at: true }], child_overrides: [{ student_id: true, digest_enabled: true }] },
  ok: { ok: true },
};

export const teacherTemplates = {
  me: { assignments: [{ ...classRef, subjects: [true] }], mode: true },
  classes: { classes: [classRef] },
  rules: { excelling_from: true, attention_below: true, inactive_days: true, weekly_minutes_floor: true, excelling_active_days: true, min_cohort: true },
  classOverview: { class: classRef, today: true, sample: true, stats: { class_average: true, needs_attention: true, avg_week_minutes: true, active_today: true, delta: { class_average: true, avg_week_minutes: true, active_today: true } }, rules: { excelling_from: true, attention_below: true, inactive_days: true, weekly_minutes_floor: true } },
  students: { students: [studentRow], subjects: [true], ...page },
  studentDetail: {
    rules: { excelling_from: true, attention_below: true, inactive_days: true, weekly_minutes_floor: true }, sample: true, today: true, min_cohort: true,
    student: { ...studentRow, school_class: true, school_section: true, class_key: true },
    stats: { average: true, syllabus: true, streak: true, week_minutes: true, prev_week_minutes: true, chapters_completed: true, chapters_total: true, videos_watched: true, videos_completed: true, active_days: true },
    subjects: [{ name: true, average: true, class_average: true }],
    exams: [{ day: true, subject: true, chapter: true, score: true }], exams_view_all: true,
    trend: [{ day: true, percent: true }],
    week: [{ day: true, minutes: true }],
    strengths: [{ title: true, subject: true, score: true }],
    revision: [{ title: true, subject: true, score: true, chapter_id: true }],
    activity: [{ type: true, at: true, subject: true, chapter: true, score: true }],
    comparison,
  },
  results: { exams: [{ day: true, subject: true, chapter: true, score: true }], ...page },
  aiSummary: {
    status: true, retry_after: true,
    summary: { week: true, language: true, name: true, structured: { "*": true }, sections: { "*": true }, text: true, based_on: true, generated_at: true, source: true, disclaimer_key: true },
  },
  doubts: { counts: { "*": true }, items: [{ id: true, chapter_id: true, chapter: true, subject: true, title: true, body: true, author_name: true, moderation_status: true, upvote_count: true, answered: true, created_at: true, answers: [{ id: true, body: true, author_name: true, role: true, mine: true, is_teacher_verified: true, created_at: true }] }], ...page },
  doubt: { id: true, chapter_id: true, chapter: true, subject: true, title: true, body: true, author_name: true, moderation_status: true, upvote_count: true, answered: true, created_at: true, answers: [{ id: true, body: true, author_name: true, role: true, mine: true, is_teacher_verified: true, created_at: true }] },
  checks: { items: [{ id: true, video_id: true, video_title: true, chapter_id: true, chapter: true, trigger_type: true, trigger_sec: true, prompt: true, options: [true], correct_answer: true, explanation: true, topic_tags: [true], mine: true, attempts: true, percent_correct: true }], ...page },
  checkStats: { id: true, attempts: true, percent_correct: true, options: [{ option: true, count: true, correct: true }] },
  id: { id: true },
  live: { classes: [classRef], reminders: true, items: [{ id: true, title: true, description: true, class: true, section: true, subject: true, chapter: true, scheduled_at: true, duration_min: true, join_url: true, registrations: true, status: true }], ...page },
  registrations: { count: true, items: [{ name: true, registered_at: true }], ...page },
  resources: { items: [{ id: true, class_key: true, title: true, file_name: true, mime: true, size_bytes: true, mine: true, created_at: true }], ...page },
  resource: { id: true, class_key: true, title: true, file_name: true, mime: true, size_bytes: true, created_at: true },
  preview: { url: true, expires_in: true, mode: true },
  feedbackSummary: { count: true, average: true, distribution: [{ stars: true, count: true }], trend: [{ week: true, average: true, count: true }] },
  feedbackVideos: { videos: [{ id: true, title: true, chapter: true, average: true, count: true }], ...page },
  feedbackReviews: { reviews: [{ name: true, stars: true, text: true, video: true, at: true }], ...page },
};

export const allowParent = allowList(parentTemplates);
export const allowTeacher = allowList(teacherTemplates);

// ---------------------------------------------------------------------------------------------------------------
// Templates for the dashboard routes the frontend uses today (/api/parent/children/:id/{dashboard,ai-summary,consent},
// /api/parent/preferences, /api/teacher/{overview,class-summary,students/:id/*,content,doubts,quick-checks,live,notes,
// feedback}). Field for field the frontend types in frontend/src/api/{parent,teacher}.ts (frontend-first rule).
const dashWeek = { start: true, days: [{ day: true, minutes: true }] };
const prefs = { digest_enabled: true, digest_channel: true, language: true, quiet_hours: { start: true, end: true }, consents: [{ student_id: true, granted: true, at: true }] };
export const parentDashboardTemplates = {
  dashboard: {
    child: { id: true, name: true, first_name: true, class: true, track: true, sample: true },
    overview: {
      videos_watched: true, study_minutes: true, day_streak: true, average_score: true, chapters_completed: true,
      delta: { videos_watched: true, study_minutes: true, average_score: true }, weeks: { current: dashWeek, previous: dashWeek },
    },
    progress: { subjects: [{ name: true, percent: true, chapters: true }], chapters: [{ title: true, subject: true, percent: true, mastery: true }] },
    results: { exams: [{ day: true, chapter: true, exam_class: true, subject: true, correct: true, total: true, percent: true }], trend: [{ start: true, weeks_ago: true, average: true, results: true }] },
    performance: {
      strengths: [true], needs_revision: [true], comparison: { available: true, min_cohort: true, child_average: true, class_average: true },
      study_time: { from_hour: true, to_hour: true, share: true }, activity: [{ day: true, minutes: true }], active_days: true,
    },
  },
  summary: { summary: { week: true, language: true, sections: { week: true, improved: true, attention: true, help: true }, based_on: [true], generated_at: true } },
  preferences: prefs,
};

const tClass = { key: true, school_code: true, class: true, section: true, student_count: true };
const tRules = { excelling_from: true, attention_below: true, inactive_days: true };
const tRow = { id: true, name: true, class: true, section: true, average: true, subjects: [{ name: true, average: true }], syllabus: true, streak: true, last_active_day: true, days_away: true, week_minutes: true, focus: { subject: true, minutes: true }, status: true };
const tMeta = { week: true, language: true, based_on: [true], source: true, generated_at: true };
const tAnswer = { id: true, body: true, author_name: true, role: true, mine: true, is_teacher_verified: true, created_at: true };
const tDoubt = { id: true, chapter_id: true, chapter: true, subject: true, title: true, body: true, author_name: true, moderation_status: true, upvote_count: true, answered: true, created_at: true, answers: [tAnswer] };
export const teacherDashboardTemplates = {
  overview: {
    classes: [tClass], selected: true, rules: tRules, sample: true, today: true, subjects: [true],
    stats: { class_average: true, needs_attention: true, avg_week_minutes: true, active_today: true, delta: { class_average: true, avg_week_minutes: true, active_today: true } },
    students: [tRow],
  },
  classSummary: {
    summary: {
      ...tMeta, threshold: true, weak: [{ subject: true, students: [{ name: true, score: true }] }],
      focus: [{ subject: true, minutes: true, students: [{ name: true, minutes: true }] }],
      priority: [{ id: true, name: true, average: true, weakest: { name: true, average: true }, days_away: true }],
      mentors: [{ id: true, name: true, subject: true, score: true }], actions: [true],
    },
  },
  studentSummary: { summary: { ...tMeta, name: true, sections: { week: true, improved: true, attention: true, actions: [true] } } },
  student: {
    rules: tRules, sample: true, today: true, min_cohort: true,
    student: { ...tRow, school_class: true, school_section: true, class_key: true },
    stats: { average: true, syllabus: true, streak: true, week_minutes: true, chapters_completed: true, chapters_total: true },
    subjects: [{ name: true, average: true, class_average: true }],
    exams: [{ day: true, subject: true, chapter: true, score: true }],
    week: [{ day: true, minutes: true }],
    strengths: [{ title: true, subject: true, score: true, chapter_id: true }],
    revision: [{ title: true, subject: true, score: true, chapter_id: true }],
    activity: [{ type: true, at: true, subject: true, chapter: true, score: true }],
  },
  content: { classes: [tClass], chapters: [{ id: true, title: true, subject: true, class: true, videos: [{ id: true, title: true, duration_sec: true }] }] },
  doubts: { counts: { "*": true }, items: [tDoubt] },
  doubt: tDoubt,
  checks: { items: [{ id: true, video_id: true, video_title: true, chapter_id: true, chapter: true, trigger_type: true, trigger_sec: true, prompt: true, options: [true], correct_answer: true, explanation: true, topic_tags: [true], mine: true, attempts: true, percent_correct: true }] },
  live: { classes: [tClass], reminders: true, items: [{ id: true, title: true, description: true, class: true, section: true, subject: true, chapter: true, scheduled_at: true, duration_min: true, join_url: true, registrations: true, status: true }] },
  notes: { items: [{ id: true, chapter_id: true, chapter: true, title: true, language: true, file_size_bytes: true, mine: true, created_at: true }] },
  link: { url: true },
  feedback: {
    count: true, average: true, distribution: [{ stars: true, count: true }], trend: [{ month: true, average: true, count: true }],
    videos: [{ id: true, title: true, chapter: true, average: true, count: true }], reviews: [{ name: true, stars: true, text: true, video: true, at: true }],
  },
  write: { id: true, ok: true },
};
export const allowParentDashboard = allowList(parentDashboardTemplates);
export const allowTeacherDashboard = allowList(teacherDashboardTemplates);
