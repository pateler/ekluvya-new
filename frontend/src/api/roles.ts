/** Parent, teacher, school-admin and admin endpoints. Ported from old schoolAdminReports.ts where they existed. */
import { api, withFixture, type Page } from './http';
import type { ChildSummary, Doubt, Lead, SchoolAnalytics, WeeklyDigest } from './types';
import * as fx from './fixtures/roles';
import { parseChildren, parseDigest, parseSchoolAnalytics } from './parse';

// Parent (old /api/parent: {success,data})
export const getChildren = () =>
  withFixture(
    (): Promise<ChildSummary[]> =>
      api<unknown>('/api/parent/children')
        .then(parseChildren)
        .then((r) =>
          r.students.flatMap((s) => {
            const id = s.id ?? s.student_id;
            return id ? [{ id, name: s.name ?? '', class_name: s.class ? `Class ${s.class}` : undefined }] : [];
          }),
        ),
    () => fx.fxChildren,
  );
export const getWeeklyDigest = (studentId: string) =>
  withFixture(
    (): Promise<WeeklyDigest> =>
      api<unknown>(`/api/parent/digest/${studentId}`)
        .then(parseDigest)
        .then((d) => ({
          student: { id: d.student.id, name: d.student.name ?? '' },
          week: { start: d.period.from, end: d.period.to },
          minutes_by_day: d.minutes_by_day,
          total_minutes: d.watch_minutes,
          videos_completed: d.videos_completed,
          current_streak: d.current_streak,
          goals_met: d.goals_met,
          quiz: { attempted: d.quick_checks_answered, correct: d.quick_checks_correct },
          weak_topics: d.weak_topics.map((w) => ({ label: w.topic, mastery: w.mastery_percent / 100 })),
        })),
    () => fx.fxDigest(studentId),
  );

// School admin
export const getSchoolAnalytics = () =>
  withFixture(
    (): Promise<SchoolAnalytics> =>
      api<unknown>('/api/school-admin/analytics')
        .then(parseSchoolAnalytics)
        .then((r) => {
          const students = r.students.map((s) => ({
            id: s.id,
            name: s.name ?? '',
            class_name: [s.class && `Class ${s.class}`, s.section].filter(Boolean).join(' ') || '—',
            minutes: s.watch_minutes ?? 0,
            videos_completed: s.videos_completed,
            last_active: s.last_active ?? null,
            active: s.active,
          }));
          const byClass = new Map<string, SchoolAnalytics['by_class'][number]>();
          for (const s of students) {
            const row = byClass.get(s.class_name) ?? { class_name: s.class_name, students: 0, active: 0, minutes: 0 };
            row.students += 1;
            row.active += s.active ? 1 : 0;
            row.minutes += s.minutes;
            byClass.set(s.class_name, row);
          }
          return {
            totals: {
              students: r.totals.students,
              active_students: r.totals.active_students,
              videos_completed: r.totals.videos_completed,
              watch_minutes: r.totals.watch_minutes ?? 0,
            },
            by_class: [...byClass.values()],
            students: students.map(({ active: _active, ...rest }) => rest),
          };
        }),
    () => fx.fxSchoolAnalytics,
  );
export const schoolAnalyticsCsvUrl = '/api/school-admin/analytics?format=csv';
export interface OttUsageRow {
  userId?: string;
  name?: string;
  className?: string;
  totalWatchSeconds?: number;
  videosWatched?: number;
  lastWatchedAt?: string | null;
  [key: string]: unknown;
}
/** Old SchoolOttUsageReports (/api/v1/reports/school-ott-usage). */
export const getOttUsage = (q: { from?: string; to?: string; className?: string }) =>
  withFixture(
    () => api<{ rows?: OttUsageRow[] } | OttUsageRow[]>('/api/v1/reports/school-ott-usage', { query: q }).then((r) => (Array.isArray(r) ? r : r.rows ?? [])),
    () =>
      fx.fxSchoolAnalytics.students.map((s) => ({
        userId: s.id,
        name: s.name,
        className: s.class_name,
        totalWatchSeconds: s.minutes * 60,
        videosWatched: s.videos_completed,
        lastWatchedAt: s.last_active,
      })),
  );
export const courseOttUsageCsvUrl = '/api/reports/course-ott-usage?format=csv';

// Teacher
/** Heatmap rows/cols arrive as { id, name } / { id, title }; the chart takes labels. */
export const getTeacherHeatmap = () =>
  withFixture(
    (): Promise<typeof fx.fxTeacherHeatmap> =>
      api<{ students: { id: string; name: string }[]; chapters: { id: string; title: string }[]; values: number[][] }>('/api/teacher/progress-heatmap').then(
        (r) => ({ students: r.students.map((s) => s.name), chapters: r.chapters.map((c) => c.title), values: r.values }),
      ),
    () => fx.fxTeacherHeatmap,
  );
export const getTeacherDoubts = () => withFixture(() => api<Page<Doubt>>('/api/doubts', { query: { status: 'open', limit: 50 } }), () => ({ total: fx.fxTeacherDoubts.length, items: fx.fxTeacherDoubts }));
export const createQuickCheck = (body: { video_id: string; trigger_type: 'timestamp' | 'end_of_video'; trigger_sec: number; prompt: string; options: string[]; correct_answer: string; explanation: string; topic_tags?: string[] }) =>
  withFixture(() => api<{ _id: string }>('/api/quick-checks', { method: 'POST', body }), () => ({ _id: `qc-${Date.now()}` }));
export const scheduleLive = (body: { title: string; scheduled_at: string; duration_min: number; join_url: string; faculty_name: string; chapter_slug?: string; description?: string }) =>
  withFixture(() => api<{ id: string }>('/api/live', { method: 'POST', body }), () => ({ id: `l-${Date.now()}` }));
/** Teacher/admin PDF upload (multipart, field `file`); the backend checks type, size and the %PDF- header. */
export const uploadChapterNote = (form: FormData) =>
  withFixture(() => api<{ id: string }>('/api/chapter-notes/upload', { method: 'POST', body: form }), () => ({ id: `pdf-${Date.now()}` }));
export const createChapterNote = (body: { chapter_id: string; content_type: 'lesson' | 'episode'; title: string; s3_key: string; is_free?: boolean; language?: 'en' | 'hi' }) =>
  withFixture(() => api<{ id: string }>('/api/chapter-notes', { method: 'POST', body }), () => ({ id: `pdf-${Date.now()}` }));

// Admin. MIGRATION-NOTE (audit 2026-12-14): the /api/v1/admin funnel, CMS-draft and site-stats calls were removed
// (that backend was dropped; see COMPLETENESS-REPORT.md known issues).
export const listLeads = () => withFixture(() => api<Lead[] | { items: Lead[] }>('/api/leads').then((r) => (Array.isArray(r) ? r : r.items)), () => fx.fxLeads);
export const listCoupons = () => withFixture(() => api<{ items: typeof fx.fxCoupons }>('/api/coupons/all', { query: { limit: 100 } }).then((r) => r.items), () => fx.fxCoupons);
export const listUsers = () => withFixture(() => api<{ items: typeof fx.fxAdminUsers }>('/api/user/all', { query: { limit: 100 } }).then((r) => r.items), () => fx.fxAdminUsers);
// MIGRATION-NOTE (audit phase 4): admin provisioning of teacher/parent username logins (/api/admin/staff-accounts).
export interface StaffAccount {
  id: string;
  role: 'teacher' | 'parent';
  name: string;
  username: string;
  phone: string | null;
  disabled: boolean;
  mustChangePassword: boolean;
  lockedUntil: string | null;
  isSample: boolean;
  createdAt: string;
  resetRequested?: boolean;
  classes?: { school: string; classLevel: string; section: string; subject: string | null }[];
  children?: number;
}
export interface NewStaffAccount {
  role: 'teacher' | 'parent';
  firstName: string;
  lastName?: string;
  username: string;
  phone?: string;
  teacher?: { schoolCode: string; classLevel: string; section?: string; subjectName?: string };
  parent?: { studentIds?: string[]; studentPhones?: string[] };
}
export const listStaffAccounts = (q: { role?: string; q?: string; page?: number } = {}) =>
  api<{ items: StaffAccount[]; pagination: { page: number; limit: number; total: number; pages: number } }>('/api/admin/staff-accounts', { query: q });
export const createStaffAccount = (body: NewStaffAccount) =>
  api<{ account: StaffAccount; password: string; links: number }>('/api/admin/staff-accounts', { method: 'POST', body });
export const resetStaffPassword = (id: string) =>
  api<{ account: StaffAccount; password: string }>(`/api/admin/staff-accounts/${id}/reset-password`, { method: 'POST', body: {} });
export const setStaffDisabled = (id: string, disabled: boolean) =>
  api<{ account: StaffAccount }>(`/api/admin/staff-accounts/${id}/disable`, { method: 'PUT', body: { disabled } });

export const updateUserRole = (id: string, role: string) =>
  withFixture(() => api<{ ok: boolean }>(`/api/user/${id}/role`, { method: 'PUT', body: { role } }), () => ({ ok: true }));
export const listModerationQueue = () =>
  withFixture(() => api<Page<Doubt>>('/api/doubts', { query: { moderation_status: 'pending', limit: 50 } }), () => ({
    total: 1,
    items: fx.fxTeacherDoubts.filter((d) => d.moderation_status === 'pending'),
  }));
