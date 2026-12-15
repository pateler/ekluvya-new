/** Old diagnostic assessment routes: /api/assessment/*, /api/report/:id/stream. */
import { api, legacyToken } from './http';

export const EXAMS = {
  FOUNDATION: { title: 'Foundation', subjects: 'Physics · Chemistry · Maths', classes: ['6', '7', '8', '9', '10'] },
  JEE_MAINS: { title: 'JEE Mains', subjects: 'Physics · Chemistry · Maths', classes: ['11', '12'] },
  JEE_ADVANCED: { title: 'JEE Advanced', subjects: 'Physics · Chemistry · Maths', classes: ['11', '12'] },
  NEET: { title: 'NEET UG', subjects: 'Physics · Chemistry · Biology', classes: ['11', '12'] },
  EAMCET_MPC: { title: 'EAMCET MPC', subjects: 'Physics · Chemistry · Maths', classes: ['11', '12'] },
} as const;
export type ExamId = keyof typeof EXAMS;
export const isExam = (v: unknown): v is ExamId => typeof v === 'string' && Object.hasOwn(EXAMS, v);

/** Partner batch per exam and class (old Setup page). */
export const BATCHES: Record<ExamId, Record<string, [id: string, name: string]>> = {
  FOUNDATION: { '6': ['X072066', '6 FOUNDATION'], '7': ['X072065', '7 FOUNDATION'], '8': ['X072064', '8 FOUNDATION'], '9': ['X072063', '9 FOUNDATION'], '10': ['X072062', '10 FOUNDATION'] },
  JEE_ADVANCED: { '11': ['X071953', 'JR JEE ADVANCE'], '12': ['X011795', 'SR JEE ADVANCE'] },
  JEE_MAINS: { '11': ['X071954', 'JR JEE MAIN'], '12': ['X011796', 'SR JEE MAIN'] },
  NEET: { '11': ['X071955', 'JR NEET'], '12': ['X011760', 'SR NEET'] },
  EAMCET_MPC: { '11': ['X071957', 'JR EAPCET'], '12': ['X071956', 'SR EAPCET'] },
};

export interface StartAssessment {
  exam: ExamId;
  userName: string;
  userClass: string;
  phone: string;
  email: string;
  userId: string | null;
  userUsername: string | null;
}
/** Old flow: save an in-progress record, register it with the partner, get the launch URL. */
export async function startAssessment(p: StartAssessment, launchBase = 'https://ekluvya.onesaz.com/partner/launch') {
  const batch = BATCHES[p.exam][p.userClass];
  const saved = await api<{ uniqueUsername?: string }>('/api/assessment/save', {
    method: 'POST',
    raw: true,
    body: { ...p, subjects: [], answers: [], level: 50, durationSec: 0, selectedChapters: [], assessmentType: 'diagnostic', status: 'in_progress' },
  });
  if (!saved.uniqueUsername) throw new Error('Failed to create assessment');
  const synced = await api<{ userId?: string }>('/api/assessment/sync-student', {
    method: 'POST',
    raw: true,
    body: { externalStudentId: saved.uniqueUsername, batchId: batch[0], batchName: batch[1], targetExamId: p.exam, class: p.userClass, displayName: p.userName },
  });
  if (!synced.userId) throw new Error('No userId returned from the test partner');
  const id = encodeURIComponent(synced.userId);
  return `${launchBase}?userId=${id}&password=${id}`;
}

export interface ReportAnswer {
  question: string;
  questionText?: string;
  options?: string[];
  chapter: string;
  subject: string;
  isCorrect: boolean;
  skipped: boolean;
  selected: number | null;
  correct: number;
  timeSec: number;
}
export interface Assessment {
  exam: string;
  userName: string;
  userClass: string;
  scorePct: number;
  correct: number;
  wrong: number;
  skipped: number;
  avgTimeSec: number;
  level: number;
  answers: ReportAnswer[];
}
export const getAssessment = (id: string) => api<Assessment>(`/api/assessment/${encodeURIComponent(id)}`);

export function splitAnalysis(raw: string): { insights: string; plan: string } {
  const m = /\s*(?:---\s*PLAN\s*---|PLAN\s*---|---\s*PLAN|SECTION\s*2\s*:?\s*4-WEEK STUDY PLAN)\s*/i.exec(raw);
  return m ? { insights: raw.slice(0, m.index).trim(), plan: raw.slice(m.index + m[0].length).trim() } : { insights: raw.trim(), plan: '' };
}

/** Server-sent events: `data: {"text"}` chunks until `data: [DONE]`. Calls onText with the text so far. */
export async function streamAnalysis(id: string, onText: (all: string) => void, signal: AbortSignal) {
  const token = legacyToken();
  const res = await fetch(`/api/report/${encodeURIComponent(id)}/stream`, {
    credentials: 'include',
    signal,
    headers: { Accept: 'text/event-stream', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let all = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    buffer += decoder.decode(value, { stream: true });
    const events = buffer.split('\n\n');
    buffer = events.pop() ?? '';
    for (const e of events) {
      if (!e.startsWith('data: ')) continue;
      const data = e.slice(6);
      if (data === '[DONE]') return;
      let msg: { text?: string; error?: string };
      try {
        msg = JSON.parse(data);
      } catch {
        continue;
      }
      if (msg.error) throw new Error(msg.error);
      if (msg.text) onText((all += msg.text));
    }
  }
}
