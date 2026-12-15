/** My Learning study planner. Contract: _archive/docs/old-new-switch/MY-LEARNING-API.md §3 (camelCase, old content ids). */
import { api } from './http';
import type { Pagination } from './myLearning';

export type ScopeType = 'syllabus' | 'subjects' | 'chapters';
export type PlanStatus = 'active' | 'paused' | 'completed' | 'exam_passed';
export type FitStatus = 'on_track' | 'tight' | 'not_enough';
export type ItemType = 'video' | 'flashcards' | 'practice' | 'revision';

export interface PlanOptionsInput {
  startToday: boolean;
  prioritiseWeak: boolean;
  revisionDays: number;
  speedFactor: number;
}
export interface PlanInput {
  examDate: string;
  hoursPerDay: number;
  studyDays: number[];
  courseRef: string;
  classRef: string;
  scopeType: ScopeType;
  subjectRefs: string[];
  chapterRefs: string[];
  options: PlanOptionsInput;
}

export interface PlannerOptions {
  levels: { id: 'school' | 'college'; title: string }[];
  courses: { courseRef: string; title: string; level: 'school' | 'college'; classCount: number }[];
  classes: { classRef: string; title: string; order: number; disabled: boolean }[];
  subjects: { subjectRef: string; title: string; chapterCount: number }[];
  chapters: {
    chapterRef: string;
    subjectRef: string;
    subjectTitle: string;
    number: number | null;
    title: string;
    videoCount: number;
    minutes: { videos: number; flashcards: number; practice: number; total: number };
  }[];
  limits: { minHours: number; maxHours: number; step: number; maxRevisionDays: number; speedFactors: number[]; maxExamDays: number };
}

export type Fix =
  | { type: 'add_hour'; apply: { hoursPerDay: number } | null; effect: { chaptersScheduled: number; chaptersChosen: number; status: FitStatus } | null }
  | {
      type: 'fewer_chapters';
      apply: { scopeType: 'chapters'; chapterRefs: string[] } | null;
      effect: { chaptersScheduled: number; chaptersChosen: number; status: FitStatus } | null;
    }
  | { type: 'move_exam'; apply: { examDate: string } | null; effect: { daysLeft: number; status: FitStatus } | null }
  | { type: 'watch_faster'; apply: { speedFactor: number } | null; effect: { hoursNeeded: number; status: FitStatus; assumes: string } | null };

export interface Preview {
  daysLeft: number;
  studyDaysAvailable: number;
  revisionDays: number;
  hoursAvailable: number;
  hoursNeeded: number;
  chaptersChosen: number;
  chaptersScheduled: number;
  chaptersOverflow: number;
  itemsTotal: number;
  sessionsTotal: number;
  status: FitStatus;
  startDate: string;
  lastStudyDate: string | null;
  fixes: Fix[];
}

export interface PlanItem {
  itemId: string;
  type: ItemType;
  ref: string | null;
  title: string;
  minutes: number;
  state: 'todo' | 'done';
  doneAt: string | null;
}
export interface PlanSession {
  sessionId: string;
  date: string;
  kind: 'study' | 'revision';
  chapterRef: string;
  chapterTitle: string;
  chapterNumber: number | null;
  subjectRef: string | null;
  subjectTitle: string;
  minutes: number;
  itemsDone: number;
  itemsTotal: number;
  done: boolean;
  items: PlanItem[];
}
export interface PlanDay {
  date: string;
  weekday: number;
  rest: boolean;
  revision: boolean;
  beforeStart: boolean;
  afterExam: boolean;
  minutes: number;
  minutesDone: number;
  sessions: PlanSession[];
}
export interface PlanSummary {
  id: string;
  name: string;
  saved: boolean;
  status: PlanStatus;
  primary: boolean;
  examDate: string;
  daysLeft: number;
  hoursPerDay: number;
  studyDays: number[];
  scopeType: ScopeType;
  scopeLabel: string;
  course: { courseRef: string; classRef: string; courseTitle: string; classTitle: string };
  itemsDone: number;
  itemsTotal: number;
  sessionsDone: number;
  sessionsTotal: number;
  percent: number;
  chaptersChosen: number;
  chaptersOverflow: number;
  createdAt: string;
  updatedAt: string;
  isSample?: boolean;
}
export interface Plan extends PlanSummary {
  input: PlanInput;
  startDate: string;
  totals: { hoursAvailable: number; hoursNeeded: number; status: FitStatus };
  revisionDays: number;
  draftExpiresAt: string | null;
  missedItems: number;
  today: { date: string; rest: boolean; sessions: PlanSession[]; nextUp: PlanSession | null };
  week: { start: string; end: string; prev: string | null; next: string | null; days: PlanDay[] };
  overflow: { chapterRef: string; subjectTitle: string; number: number | null; title: string }[];
}
export interface CompleteResult {
  item: PlanItem;
  session: { sessionId: string; itemsDone: number; itemsTotal: number; done: boolean };
  plan: { itemsDone: number; itemsTotal: number; sessionsDone: number; sessionsTotal: number; percent: number };
}

export const getPlannerOptions = (q: { level?: string; courseRef?: string; classRef?: string } = {}) => api<PlannerOptions>('/api/planner/options', { query: q });
export const previewPlan = (input: PlanInput) => api<Preview>('/api/planner/preview', { method: 'POST', body: input });
export const createPlan = (input: PlanInput, name?: string) => api<Plan>('/api/planner/plans', { method: 'POST', body: { ...input, ...(name ? { name } : {}) } });
export const listPlans = (page = 1, limit = 20) => api<{ items: PlanSummary[]; pagination: Pagination }>('/api/planner/plans', { query: { page, limit } });
export const getPlan = (id: string, week?: string) => api<Plan>(`/api/planner/plans/${id}`, { query: { week } });
export const updatePlan = (id: string, body: { name?: string; saved?: true; input?: PlanInput }) => api<Plan>(`/api/planner/plans/${id}`, { method: 'PUT', body });
export type PlanAction = 'primary' | 'pause' | 'resume' | 'duplicate' | 'reschedule';
const ACTIONS: Record<PlanAction, (id: string) => Promise<Plan>> = {
  primary: (id) => api<Plan>(`/api/planner/plans/${id}/primary`, { method: 'POST' }),
  pause: (id) => api<Plan>(`/api/planner/plans/${id}/pause`, { method: 'POST' }),
  resume: (id) => api<Plan>(`/api/planner/plans/${id}/resume`, { method: 'POST' }),
  duplicate: (id) => api<Plan>(`/api/planner/plans/${id}/duplicate`, { method: 'POST' }),
  reschedule: (id) => api<Plan>(`/api/planner/plans/${id}/reschedule`, { method: 'POST' }),
};
export const planAction = (id: string, action: PlanAction) => ACTIONS[action](id);
export const deletePlan = (id: string) => api<{ id: string; deleted: true }>(`/api/planner/plans/${id}`, { method: 'DELETE' });
export const completePlanItem = (id: string, sessionId: string, itemId: string) =>
  api<CompleteResult>(`/api/planner/plans/${id}/sessions/${sessionId}/items/${itemId}/complete`, { method: 'POST' });

export const sessionDay = (sessionId: string) => {
  const m = /^(\d{4})(\d{2})(\d{2})-\d+$/.exec(sessionId);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : undefined;
};

/** Where a plan item opens. Videos deep-link the player with ?plan=&session=. */
export const itemHref = (planId: string, s: Pick<PlanSession, 'sessionId' | 'chapterNumber'>, it: Pick<PlanItem, 'type' | 'ref'>) => {
  if (it.type === 'video' && it.ref) return `/watch/${s.chapterNumber ?? 1}/${it.ref}?${new URLSearchParams({ plan: planId, session: s.sessionId })}`;
  if (it.type === 'practice') return '/quiz';
  return '/app/revise';
};
