/** Parent dashboard API (old /api/parent plus its dashboard additions). */
import { api, USE_FIXTURES } from './http';

export type Mastery = 'strong' | 'developing' | 'needs_work' | null;
export interface Week {
  start: string;
  days: { day: string; minutes: number | null }[];
}
export interface ExamRow {
  day: string;
  chapter: string | null;
  exam_class: string | null;
  subject: string | null;
  correct: number;
  total: number;
  percent: number;
}
export interface Dashboard {
  child: { id: string; name: string; first_name: string | null; class: string | null; track: string | null; sample: boolean };
  overview: {
    videos_watched: number;
    study_minutes: number;
    day_streak: number;
    average_score: number | null;
    chapters_completed: number;
    delta: { videos_watched: number | null; study_minutes: number | null; average_score: number | null };
    weeks: { current: Week; previous: Week };
  };
  progress: { subjects: { name: string; percent: number; chapters: number }[]; chapters: { title: string; subject: string; percent: number; mastery: Mastery }[] };
  results: { exams: ExamRow[]; trend: { start: string; weeks_ago: number; average: number | null; results: number }[] };
  performance: {
    strengths: string[];
    needs_revision: string[];
    comparison: { available: boolean; min_cohort: number; child_average?: number; class_average?: number };
    study_time: { from_hour: number; to_hour: number; share: number } | null;
    activity: { day: string; minutes: number }[];
    active_days: number;
  };
}
export interface Summary {
  week: string;
  language: 'en' | 'hi';
  sections: { week: string; improved: string; attention: string; help: string };
  based_on: string[];
  generated_at: string;
}
export interface Preferences {
  digest_enabled: boolean;
  digest_channel: 'email' | 'whatsapp' | 'in_app';
  language: 'en' | 'hi';
  quiet_hours: { start: string; end: string };
  consents: { student_id: string; granted: boolean; at: string }[];
}
export interface Child {
  id: string;
  name: string;
  class: string | null;
}

// Sample data is for local review only: needs the fixtures flag AND a non-production build, so the
// fixture file is not even emitted by a production build.
const load = import.meta.env.PROD ? null : () => import('./fixtures/parent');
const demo = USE_FIXTURES && load !== null;
const sample = async <T>(pick: (m: typeof import('./fixtures/parent')) => T): Promise<T> => pick(await load!());

export const getChildren = (): Promise<Child[]> =>
  demo
    ? sample((m) => m.fxParentChildren)
    : api<{ students: { id: string; name: string; class: string | null }[] }>('/api/parent/children').then((r) =>
        r.students.map((s) => ({ id: s.id, name: s.name, class: s.class })),
      );
export const getDashboard = (id: string): Promise<Dashboard> =>
  demo ? sample((m) => m.fxDashboard(id)) : api<Dashboard>(`/api/parent/children/${id}/dashboard`);
export const getSummary = (id: string, lang: 'en' | 'hi'): Promise<{ summary: Summary | null }> =>
  demo ? sample((m) => m.fxSummary(id)) : api<{ summary: Summary | null }>(`/api/parent/children/${id}/ai-summary`, { query: { lang } });
export const getPreferences = (): Promise<Preferences> => (demo ? sample((m) => m.fxPreferences) : api<Preferences>('/api/parent/preferences'));
export const savePreferences = (body: Partial<Omit<Preferences, 'consents'>>) =>
  demo
    ? sample((m) => ({ ...m.fxPreferences, ...body }))
    : api<Preferences>('/api/parent/preferences', { method: 'PUT', body });
export const setConsent = (id: string, granted: boolean) =>
  demo ? sample((m) => m.fxPreferences) : api<Preferences>(`/api/parent/children/${id}/consent`, { method: 'PUT', body: { granted } });
export const unlinkChild = (id: string) => (demo ? Promise.resolve({}) : api<unknown>(`/api/parent/children/${id}`, { method: 'DELETE' }));
