/** Parent / teacher / school-admin / admin fixtures (VITE_USE_FIXTURES=true only). */
import type { ChildSummary, Doubt, Lead, SchoolAnalytics, WeeklyDigest } from '../types';
import { fxDoubts } from './learner';

const day = (offset: number) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.toISOString().slice(0, 10);
};

export const fxChildren: ChildSummary[] = [
  { id: 'stu-1', name: 'Ananya', class_name: 'Class 8' },
  { id: 'stu-2', name: 'Rohan', class_name: 'Class 6' },
];

export const fxDigest = (studentId: string): WeeklyDigest => ({
  student: { id: studentId, name: fxChildren.find((c) => c.id === studentId)?.name ?? 'Ananya' },
  week: { start: day(-6), end: day(0) },
  minutes_by_day: [22, 35, 0, 41, 28, 55, 18].map((minutes, i) => ({ day: day(i - 6), minutes })),
  total_minutes: 199,
  videos_completed: 9,
  current_streak: 3,
  goals_met: 4,
  quiz: { attempted: 18, correct: 13 },
  weak_topics: [
    { label: 'Inverse proportion', mastery: 0.38 },
    { label: 'Laws of exponents', mastery: 0.5 },
  ],
});

const STUDENTS = ['Ananya S', 'Aarav K', 'Diya M', 'Kabir R', 'Ishaan P', 'Meera T', 'Vihaan G', 'Saanvi D'];
export const fxSchoolAnalytics: SchoolAnalytics = {
  totals: { students: 412, active_students: 318, watch_minutes: 48210, videos_completed: 2894 },
  by_class: [
    { class_name: 'Class 6', students: 88, active: 61, minutes: 8120 },
    { class_name: 'Class 7', students: 79, active: 64, minutes: 9050 },
    { class_name: 'Class 8', students: 92, active: 75, minutes: 12440 },
    { class_name: 'Class 9', students: 84, active: 66, minutes: 10180 },
    { class_name: 'Class 10', students: 69, active: 52, minutes: 8420 },
  ],
  students: STUDENTS.map((name, i) => ({
    id: `s-${i}`,
    name,
    class_name: `Class ${6 + (i % 5)}`,
    minutes: 420 - i * 37,
    videos_completed: 31 - i * 3,
    last_active: i === 7 ? null : day(-i),
  })),
};

export const fxTeacherHeatmap = {
  students: STUDENTS.slice(0, 6),
  chapters: ['Math Tools', 'Rational No.', 'Lin. Eq.', 'Polynomials', 'Coord. Geo.'],
  values: [
    [100, 80, 45, 10, 0],
    [90, 60, 30, 0, 0],
    [100, 100, 85, 40, 15],
    [70, 35, 5, 0, 0],
    [55, 20, 0, 0, 0],
    [100, 95, 70, 55, 30],
  ],
};

export const fxTeacherDoubts: Doubt[] = [
  ...fxDoubts,
  {
    id: 'd-3',
    chapter_id: 'ch-1',
    video_id: 'ag-4',
    title: 'Why is a⁰ = 1?',
    body: 'Every number to the power 0 is 1 — but why?',
    timestamp_sec: 512,
    author_name: 'Kabir',
    is_mine: false,
    moderation_status: 'approved',
    upvote_count: 4,
    upvoted: false,
    answers: [],
  },
];

export const fxLeads: Lead[] = [
  { _id: 'ld-1', type: 'b2b_school', name: 'Sunrise Public School', phone: '98•••••120', email: 'principal@…', createdAt: day(-1), stage: 'new' },
  { _id: 'ld-2', type: 'callback', name: 'Priya Nair', phone: '97•••••455', createdAt: day(-2), stage: 'contacted' },
  { _id: 'ld-3', type: 'course_finder', name: 'Rahul Verma', phone: '99•••••301', createdAt: day(-4), stage: 'new' },
];

export const fxAdminUsers = [
  { id: 'u-1', name: 'Ananya S', phone: '98•••••120', role: 'student', status: 'active', created_at: day(-60) },
  { id: 'u-2', name: 'Sunita S', phone: '98•••••121', role: 'parent', status: 'active', created_at: day(-60) },
  { id: 'u-3', name: 'Prof. Sudha Sridhar', phone: '90•••••010', role: 'teacher', status: 'active', created_at: day(-300) },
  { id: 'u-4', name: 'Sunrise Admin', phone: '91•••••777', role: 'schoolAdmin', status: 'active', created_at: day(-120) },
];

export const fxCoupons = [
  { code: 'EKLUVYA20', percent: 20, uses: 184, max_uses: 1000, expires_at: day(30), active: true },
  { code: 'SCHOOL50', percent: 50, uses: 41, max_uses: 100, expires_at: day(10), active: true },
  { code: 'DIWALI25', percent: 25, uses: 610, max_uses: 600, expires_at: day(-20), active: false },
];

