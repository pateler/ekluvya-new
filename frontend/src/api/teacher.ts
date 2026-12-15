/** Teacher dashboard API (/api/teacher/*; PDF upload reuses /api/chapter-notes/upload). */
import { api } from './http';

export type Status = 'excelling' | 'on_track' | 'attention';
export interface Rules {
  excelling_from: number;
  attention_below: number;
  inactive_days: number;
}
export interface TeacherClass {
  key: string;
  school_code: string;
  class: string;
  section: string;
  student_count: number;
}
export interface StudentRow {
  id: string;
  name: string;
  class: string | null;
  section: string | null;
  average: number | null;
  subjects: { name: string; average: number }[];
  syllabus: number | null;
  streak: number;
  last_active_day: string | null;
  days_away: number | null;
  week_minutes: number;
  focus: { subject: string; minutes: number } | null;
  status: Status;
}
export interface Overview {
  classes: TeacherClass[];
  selected: string | null;
  rules: Rules;
  sample: boolean;
  today: string;
  subjects: string[];
  stats: {
    class_average: number | null;
    needs_attention: number;
    avg_week_minutes: number | null;
    active_today: number;
    delta: { class_average: number | null; avg_week_minutes: number | null; active_today: number | null };
  };
  students: StudentRow[];
}
export interface SummaryMeta {
  week: string;
  language: 'en' | 'hi';
  based_on: string[];
  source: 'ai' | 'template';
  generated_at: string;
}
export interface ClassSummary extends SummaryMeta {
  threshold: number;
  weak: { subject: string; students: { name: string; score: number }[] }[];
  focus: { subject: string; minutes: number; students: { name: string; minutes: number }[] }[];
  priority: { id: string; name: string; average: number | null; weakest: { name: string; average: number } | null; days_away: number | null }[];
  mentors: { id: string; name: string; subject: string; score: number }[];
  actions: string[];
}
export interface StudentSummary extends SummaryMeta {
  name: string;
  sections: { week: string; improved: string; attention: string; actions: string[] };
}
export interface TopicRow {
  title: string;
  subject: string;
  score: number;
  chapter_id?: string | null;
}
export interface Activity {
  type: 'watched' | 'test' | 'practice';
  at: string;
  subject: string | null;
  chapter: string | null;
  score?: number;
}
export interface StudentDetail {
  rules: Rules;
  sample: boolean;
  today: string;
  min_cohort: number;
  student: StudentRow & { school_class: string; school_section: string; class_key: string };
  stats: {
    average: number | null;
    syllabus: number | null;
    streak: number;
    week_minutes: number;
    chapters_completed: number;
    chapters_total: number;
  };
  subjects: { name: string; average: number; class_average: number | null }[];
  exams: { day: string; subject: string | null; chapter: string | null; score: number }[];
  week: { day: string; minutes: number }[];
  strengths: TopicRow[];
  revision: TopicRow[];
  activity: Activity[];
}
export interface Content {
  classes: TeacherClass[];
  chapters: { id: string; title: string; subject: string; class: string; videos: { id: string; title: string; duration_sec: number | null }[] }[];
}
export interface DoubtAnswer {
  id: string;
  body: string;
  author_name: string;
  role: string;
  mine: boolean;
  is_teacher_verified: boolean;
  created_at: string;
}
export interface TeacherDoubt {
  id: string;
  chapter_id: string;
  chapter: string | null;
  subject: string | null;
  title: string;
  body: string;
  author_name: string;
  moderation_status: 'approved' | 'pending' | 'flagged';
  upvote_count: number;
  answered: boolean;
  created_at: string;
  answers: DoubtAnswer[];
}
export type DoubtStatus = 'unanswered' | 'answered' | 'flagged';
export interface Doubts {
  counts: Record<DoubtStatus | 'all', number>;
  items: TeacherDoubt[];
}
export interface CheckInput {
  video_id: string;
  trigger_type: 'timestamp' | 'end_of_video';
  trigger_sec: number;
  prompt: string;
  options: string[];
  correct_answer: string;
  explanation: string;
  topic_tags?: string[];
}
export interface Check extends Omit<CheckInput, 'topic_tags'> {
  id: string;
  video_title: string | null;
  chapter_id: string | null;
  chapter: string | null;
  topic_tags: string[];
  mine: boolean;
  attempts: number;
  percent_correct: number | null;
}
export interface LiveInput {
  title: string;
  class_key: string;
  subject?: string;
  chapter?: string;
  description?: string;
  scheduled_at: string;
  duration_min: number;
  join_url: string;
}
export interface LiveSession {
  id: string;
  title: string;
  description: string;
  class: string | null;
  section: string | null;
  subject: string | null;
  chapter: string | null;
  scheduled_at: string;
  duration_min: number;
  join_url: string;
  registrations: number;
  status: 'upcoming' | 'past' | 'cancelled';
}
export interface LiveList {
  classes: TeacherClass[];
  reminders: 'scheduled' | 'off';
  items: LiveSession[];
}
export interface Note {
  id: string;
  chapter_id: string;
  chapter: string | null;
  title: string;
  language: string;
  file_size_bytes: number | null;
  mine: boolean;
  created_at: string;
}
export interface Feedback {
  count: number;
  average: number | null;
  distribution: { stars: number; count: number }[];
  trend: { month: string; average: number; count: number }[];
  videos: { id: string; title: string; chapter: string | null; average: number; count: number }[];
  reviews: { name: string; stars: number; text: string; video: string; at: string }[];
}

const t = '/api/teacher';
type Lang = 'en' | 'hi';
export const getOverview = (classKey?: string) => api<Overview>(`${t}/overview`, { query: { class: classKey } });
export const getClassSummary = (classKey: string, lang: Lang) => api<{ summary: ClassSummary | null }>(`${t}/class-summary`, { query: { class: classKey, lang } });
export const getStudent = (id: string) => api<StudentDetail>(`${t}/students/${encodeURIComponent(id)}/overview`);
export const getStudentSummary = (id: string, lang: Lang) =>
  api<{ summary: StudentSummary | null }>(`${t}/students/${encodeURIComponent(id)}/ai-summary`, { query: { lang } });
export const getContent = () => api<Content>(`${t}/content`);

export const getDoubts = () => api<Doubts>(`${t}/doubts`);
export const answerDoubt = (id: string, body: string) => api<TeacherDoubt>(`${t}/doubts/${id}/answers`, { method: 'POST', body: { body } });
export const verifyDoubtAnswer = (id: string, answer_id: string) => api<TeacherDoubt>(`${t}/doubts/${id}/verify`, { method: 'PUT', body: { answer_id } });
export const flagDoubt = (id: string, reason: string) => api<TeacherDoubt>(`${t}/doubts/${id}/flag`, { method: 'POST', body: { reason } });

export const getChecks = () => api<{ items: Check[] }>(`${t}/quick-checks`);
export const saveCheck = (body: CheckInput, id?: string) =>
  api<{ id: string }>(id ? `${t}/quick-checks/${id}` : `${t}/quick-checks`, { method: id ? 'PUT' : 'POST', body });
export const removeCheck = (id: string) => api<unknown>(`${t}/quick-checks/${id}`, { method: 'DELETE' });

export const getLive = () => api<LiveList>(`${t}/live`);
export const saveLive = (body: LiveInput, id?: string) => api<{ id: string }>(id ? `${t}/live/${id}` : `${t}/live`, { method: id ? 'PUT' : 'POST', body });
export const cancelLive = (id: string) => api<unknown>(`${t}/live/${id}/cancel`, { method: 'POST' });

export const getNotes = () => api<{ items: Note[] }>(`${t}/notes`);
export const uploadNote = (form: FormData) => api<{ id: string }>('/api/chapter-notes/upload', { method: 'POST', body: form });
export const replaceNote = (id: string, form: FormData) => api<{ id: string }>(`${t}/notes/${id}/file`, { method: 'PUT', body: form });
export const removeNote = (id: string) => api<unknown>(`${t}/notes/${id}`, { method: 'DELETE' });
export const noteLink = (id: string) => api<{ url: string }>(`${t}/notes/${id}/download`);

export const getFeedback = () => api<Feedback>(`${t}/feedback`);
