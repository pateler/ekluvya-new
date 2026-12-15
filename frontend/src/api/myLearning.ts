/** My Learning hub. Contract: _archive/docs/old-new-switch/MY-LEARNING-API.md (camelCase, old content ids). */
import { api } from './http';

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  total_pages: number;
}
export interface VideoRef {
  contentRef: string;
  title: string;
  chapterRef: string | null;
  chapterTitle: string | null;
  chapterNumber: number | null;
  subjectRef: string | null;
  subjectTitle: string | null;
  durationSec: number;
  provider: string | null;
  thumbnail: string | null;
}
export interface ResumeVideo extends VideoRef {
  resumePositionSec: number;
  percent: number;
  completed: boolean;
  lastWatchedAt: string | null;
}
export type NextReason = 'paused' | 'plan' | 'weak' | 'next';
export interface Goal {
  videosPerDay: number;
  allowedValues: number[];
  videosToday: number;
  percent: number;
  met: boolean;
}
export interface Overview {
  student: { name: string; firstName: string; className: string | null; trackName: string | null; profileId: string | null };
  profiles: { id: string; name: string; active: boolean }[];
  goal: Goal;
  stats: { currentStreak: number; longestStreak: number; watchedMinutes: number; notesCount: number };
  nextBest: (ResumeVideo & { reason: NextReason; reasonTopic: string | null }) | null;
  continueWatching: ResumeVideo[];
  hasActivity: boolean;
}
export type ChapterState = 'in_progress' | 'completed' | 'not_started';
export interface ChapterRow {
  chapterRef: string;
  number: number | null;
  title: string;
  subjectRef: string | null;
  subjectTitle: string | null;
  videosDone: number;
  videosTotal: number;
  percent: number;
  state: ChapterState;
  lastWatchedAt: string | null;
}
export interface ChaptersResponse {
  groups: { subjectRef: string | null; subjectTitle: string | null; chapters: ChapterRow[] }[];
  totals: { chapters: number; completed: number; inProgress: number; notStarted: number };
  subjects: { subjectRef: string; subjectTitle: string | null }[];
  pagination: Pagination;
}
export interface VideoItem extends ResumeVideo {
  bookmarkId: string;
  savedAt: string | null;
  isSample?: boolean;
}
export interface NoteItem {
  noteId: string;
  contentRef: string;
  videoTitle: string | null;
  chapterRef: string | null;
  chapterTitle: string | null;
  subjectRef: string | null;
  subjectTitle: string | null;
  title: string;
  excerpt: string;
  content: string;
  timestampSec: number;
  createdAt: string;
  updatedAt: string;
  isSample?: boolean;
}
export type ListTab = 'videos' | 'notes';
export interface ListResponse<T> {
  counts: { videos: number; notes: number };
  tab: ListTab;
  items: T[];
  filters: { subjects: { subjectRef: string; subjectTitle: string | null }[]; chapters: { chapterRef: string; chapterTitle: string | null; subjectRef: string | null }[] };
  pagination: Pagination;
}
export interface ListQuery {
  q?: string;
  subject?: string;
  chapter?: string;
  sort?: 'recent' | 'subject';
  page?: number;
  limit?: number;
}

export const getOverview = () => api<Overview>('/api/my-learning/overview');
export const setGoalVideos = (videosPerDay: number) => api<Goal>('/api/my-learning/goal', { method: 'PUT', body: { videosPerDay } });
export const getChapterCompletion = (q: { subject?: string; state?: string; sort?: string; page?: number; limit?: number }) =>
  api<ChaptersResponse>('/api/my-learning/chapters', { query: q });
export const getVideoList = (q: ListQuery) => api<ListResponse<VideoItem>>('/api/my-learning/list', { query: { tab: 'videos', ...q } });
export const getNoteList = (q: ListQuery) => api<ListResponse<NoteItem>>('/api/my-learning/list', { query: { tab: 'notes', ...q } });
// Writes stay on the existing F7 / F6 routes (unchanged).
export const toggleVideoSaved = (contentRef: string) =>
  api<{ bookmarked: boolean }>('/api/bookmarks/toggle', { method: 'POST', body: { kind: 'video', id: contentRef } });
export const editNote = (noteId: string, content: string) => api<{ id: string }>(`/api/notes/${noteId}`, { method: 'PUT', body: { content } });
export const removeNote = (noteId: string) => api<{ id: string; deleted: boolean }>(`/api/notes/${noteId}`, { method: 'DELETE' });

/** Old-site watch URL (redirects to the player); `t` opens it at that second. */
export const watchHref = (v: { contentRef: string; chapterNumber?: number | null }, t?: number, extra?: Record<string, string>) => {
  const qs = new URLSearchParams({ ...(t && t > 0 ? { t: String(Math.floor(t)) } : {}), ...(extra ?? {}) }).toString();
  return `/watch/${v.chapterNumber ?? 1}/${v.contentRef}${qs ? `?${qs}` : ''}`;
};

// ---------------------------------------------------------------- B4–B7 (MY-LEARNING-API.md §4–§7)

export type BadgeCategory = 'first_steps' | 'streaks' | 'videos' | 'chapters' | 'quizzes' | 'goals' | 'planner' | 'xp';
export type BadgeUnit = 'days' | 'videos' | 'chapters' | 'answers' | 'goals' | 'sessions' | 'xp';
export interface MlBadge {
  code: string;
  title: string;
  title_hi: string | null;
  description: string;
  icon: string;
  rule: string;
  threshold: number;
  earned: boolean;
  earned_at: string | null;
  progress: number;
  category: BadgeCategory;
  remaining: number;
  percent: number;
  unit: BadgeUnit;
}
export interface BadgeSummary {
  earned: number;
  total: number;
  percent: number;
  currentStreak: number;
  longestStreak: number;
  next: MlBadge | null;
}
export const getMlBadges = () => api<{ badges: MlBadge[] }>('/api/gamification/badges').then((r) => r.badges);
export const getBadgeSummary = () => api<BadgeSummary>('/api/my-learning/badges/summary');

export interface GroupItem {
  id: string;
  name: string;
  classSlug: string | null;
  inviteCode: string | null;
  memberCount: number;
  isOwner: boolean;
  createdAt: string | null;
}
export interface GroupDetail {
  id: string;
  name: string;
  classSlug: string | null;
  inviteCode: string | null;
  shareUrl: string | null;
  isOwner: boolean;
  members: { memberRef: string; displayName: string; you: boolean }[];
  leaderboard: { memberRef: string; displayName: string; xp: number; rank: number }[];
  youOptedIn: boolean;
  consentRequired: boolean;
}
export type ReportReason = 'spam' | 'abuse' | 'unsafe' | 'other';
export const getGroups = (page = 1) => api<{ items: GroupItem[]; pagination: Pagination }>('/api/my-learning/groups', { query: { page, limit: 50 } });
export const getGroup = (id: string) => api<GroupDetail>(`/api/my-learning/groups/${id}`);
export const createMlGroup = (name: string) => api<{ id: string; name: string; inviteCode: string | null }>('/api/my-learning/groups', { method: 'POST', body: { name } });
export const joinMlGroup = (invite_code: string) => api<{ id: string; name: string }>('/api/my-learning/groups/join', { method: 'POST', body: { invite_code } });
export const reportMlGroup = (id: string, body: { memberRef?: string; reason: ReportReason; note?: string }) =>
  api<{ reported: boolean }>(`/api/my-learning/groups/${id}/report`, { method: 'POST', body });
/** F9 routes, unchanged: leave a group and the leaderboard opt-in. */
export const leaveMlGroup = (id: string) => api<{ left: boolean }>(`/api/groups/${id}/leave`, { method: 'POST' });
export const setLeaderboardOptIn = (opt_in: boolean) => api<{ opted_in: boolean }>('/api/leaderboard/opt-in', { method: 'PUT', body: { opt_in } });

export type LiveStatus = 'upcoming' | 'live' | 'ended';
export interface LiveItem {
  id: string;
  title: string;
  description: string | null;
  facultyName: string;
  subject: string | null;
  className: string | null;
  scheduledAt: string;
  durationMin: number;
  endsAt: string;
  registered: boolean;
  joinUrl: string | null;
  status: LiveStatus;
  isSample?: boolean;
}
export interface LiveResponse {
  items: LiveItem[];
  pagination: Pagination;
  counts: { upcoming: number; liveNow: number };
}
export const getLive = (when: 'upcoming' | 'past', page = 1) => api<LiveResponse>('/api/my-learning/live', { query: { when, page, limit: 50 } });
/** F17 routes, unchanged. */
export const registerMlLive = (id: string) => api<{ registered: boolean }>(`/api/live/${id}/register`, { method: 'POST' });
export const unregisterMlLive = (id: string) => api<{ registered: boolean }>(`/api/live/${id}/register`, { method: 'DELETE' });

export interface ReportSummary {
  week: {
    start: string;
    end: string;
    studyMinutes: number;
    videosCompleted: number;
    activeDays: number;
    currentStreak: number;
    deltas: { studyMinutes: number | null; videosCompleted: number | null };
  };
  subjects: { subjectRef: string | null; subjectTitle: string; percent: number }[];
  strengths: { topic: string; subject: string | null; mastery: number }[];
  needsRevision: { topic: string; subject: string | null; mastery: number; chapterRef: string | null }[];
  exams: {
    items: { id: string; title: string; subject: string | null; chapter: string | null; score: number; total: number; percent: number; takenAt: string | null; reportPath: string }[];
    total: number;
  };
  digest: { summary: string; generatedAt: string; aiGenerated: boolean } | null;
}
export const getReportSummary = (lang: 'en' | 'hi') => api<ReportSummary>('/api/my-learning/reports/summary', { query: { lang } });
