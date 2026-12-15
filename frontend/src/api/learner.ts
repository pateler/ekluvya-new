/** Learner features F1–F17 on /backend (/api/*, sendRsp envelope) + the v1 learner/AI endpoints. */
import { parseContinue, parseTutorAnswer, parseTutorHistory } from './parse';
import { api, withFixture, type Page } from './http';
import type {
  Badge,
  Bookmark,
  ChapterNotePdf,
  ChapterProgress,
  ContinueItem,
  Doubt,
  Duel,
  Flashcard,
  GamificationMe,
  LeaderboardRow,
  LiveSession,
  Note,
  QuickCheck,
  QuickCheckResult,
  ReminderInboxItem,
  ReminderPrefs,
  SaveProgressResult,
  StudyGroup,
  StudyPlan,
  TeacherComparisonRow,
  TutorMessage,
  WeakTopic,
} from './types';
import * as fx from './fixtures/learner';
import { fxChapterProgress } from './fixtures/catalog';

const page = <T>(items: T[]): Page<T> => ({ total: items.length, items });

// F1 progress
export const saveProgress = (videoId: string, position: number, duration: number) =>
  withFixture(
    () => api<SaveProgressResult>(`/api/progress/video/${videoId}`, { method: 'PUT', body: { position, duration } }),
    () => ({ video_id: videoId, position_sec: Math.round(position), duration_sec: duration, completed: position >= duration * 0.9 }),
  );
export const getChapterProgress = (chapterId: string) =>
  withFixture(
    () => api<ChapterProgress>(`/api/progress/chapter/${chapterId}`),
    () => ({ chapter_id: chapterId, percent_complete: fxChapterProgress[chapterId] ?? 0, completed_videos: 1, total_videos: 32 }),
  );
export const getContinue = (limit = 10) =>
  withFixture(
    (): Promise<Page<ContinueItem>> =>
      api<unknown>('/api/progress/continue', { query: { limit } })
        .then(parseContinue)
        .then((r) => {
          const items = r.items.flatMap((c): ContinueItem[] =>
            c.last_video_id
              ? [
                  {
                    video_id: c.last_video_id,
                    title: c.title ?? '',
                    chapter_title: c.title ?? undefined,
                    position_sec: c.last_position_sec ?? 0,
                    duration_sec: 0, // not in the chapter roll-up; the card uses the chapter percent instead
                    percent: c.percent_complete ?? undefined,
                    updated_at: c.last_watched_at ?? undefined,
                  },
                ]
              : [],
          );
          return { total: items.length, items };
        }),
    () => page(fx.fxContinue),
  );

// F2 gamification
export const getGamification = () => withFixture(() => api<GamificationMe>('/api/gamification/me'), () => fx.fxGamification);
export const setDailyGoal = (minutes: number) =>
  withFixture(() => api<GamificationMe['stats']>('/api/gamification/goal', { method: 'PUT', body: { daily_goal_minutes: minutes } }), () => ({
    ...fx.fxGamification.stats,
    daily_goal_minutes: minutes,
  }));
export const getBadges = () => withFixture(() => api<{ badges: Badge[] }>('/api/gamification/badges').then((r) => r.badges), () => fx.fxBadges);

// F3 reminders
export const getReminderPrefs = () => withFixture(() => api<ReminderPrefs>('/api/reminders/preferences'), () => fx.fxReminderPrefs);
export const updateReminderPrefs = (body: Partial<ReminderPrefs>) =>
  withFixture(() => api<ReminderPrefs>('/api/reminders/preferences', { method: 'PUT', body }), () => ({ ...fx.fxReminderPrefs, ...body }));
export const getInbox = () => withFixture(() => api<Page<ReminderInboxItem>>('/api/reminders/inbox'), () => page(fx.fxInbox));

/** Header bell, every role: GET /api/notifications. Title/body are translation keys plus params (no prose from the server). */
export interface AppNotification {
  id: string;
  type: string;
  title_key: string;
  body_key: string;
  params: Record<string, string | number>;
  link: string | null;
  read: boolean;
  created_at: string;
}
export const getNotifications = () =>
  withFixture(
    () => api<{ items: AppNotification[]; total: number; unread: number }>('/api/notifications', { query: { limit: 20 } }),
    () => ({ items: [] as AppNotification[], total: 0, unread: 0 }),
  );
export const markAllNotificationsRead = () =>
  withFixture(() => api<{ updated: number; unread: number }>('/api/notifications/read', { method: 'POST', body: { all: true } }), () => ({ updated: 0, unread: 0 }));

// F4 quick checks
export const getQuickChecks = (videoId: string) =>
  withFixture(() => api<{ quick_checks: QuickCheck[] }>(`/api/quick-checks/video/${videoId}`).then((r) => r.quick_checks), () => fx.fxQuickChecks.map((q) => ({ ...q, lessonId: videoId })));
export const submitQuickCheck = (id: string, selected: string) =>
  withFixture(
    (): Promise<QuickCheckResult> =>
      api<{ is_correct: boolean; correct_answer?: string; explanation?: string; xp_awarded?: number }>(`/api/quick-checks/${id}/attempt`, {
        method: 'POST',
        body: { selected_answer: selected },
      }).then((r) => ({ correct: r.is_correct, correct_answer: r.correct_answer, explanation: r.explanation, xp_awarded: r.xp_awarded })),
    () => {
      const correct = fx.fxQuickCheckAnswers[id] === selected;
      return { correct, correct_answer: fx.fxQuickCheckAnswers[id], xp_awarded: correct ? 10 : 0 };
    },
  );

// F5 flashcards
export const getFlashcardsToday = () =>
  withFixture(() => api<{ cards: Flashcard[]; due_total: number; deck_total: number }>('/api/flashcards/today'), () => ({
    cards: fx.fxFlashcards,
    due_total: fx.fxFlashcards.length,
    deck_total: 26,
  }));
export const reviewFlashcard = (id: string, grade: number) =>
  withFixture(() => api<Flashcard>(`/api/flashcards/${id}/review`, { method: 'POST', body: { grade } }), () => ({
    ...fx.fxFlashcards.find((c) => c.id === id)!,
    repetitions: grade >= 3 ? 1 : 0,
  }));

// F6 notes
export const listNotes = (q: { video_id?: string; chapter_id?: string } = {}) =>
  withFixture(() => api<Page<Note>>('/api/notes', { query: { ...q, limit: 100 } }), () =>
    page(fx.fxNotes.filter((n) => (!q.video_id || n.video_id === q.video_id) && (!q.chapter_id || n.chapter_id === q.chapter_id))),
  );
export const createNote = (body: { video_id: string; timestamp_sec: number; content: string }) =>
  withFixture(() => api<Note>('/api/notes', { method: 'POST', body }), () => ({
    id: `n-${Date.now()}`,
    chapter_id: 'ch-1',
    created_at: new Date().toISOString(),
    ...body,
  }));
export const updateNote = (id: string, content: string) =>
  withFixture(() => api<Note>(`/api/notes/${id}`, { method: 'PUT', body: { content } }), () => ({ ...fx.fxNotes[0], id, content }));
export const deleteNote = (id: string) =>
  withFixture(() => api<{ id: string; deleted: boolean }>(`/api/notes/${id}`, { method: 'DELETE' }), () => ({ id, deleted: true }));

// F7 bookmarks
export const listBookmarks = (kind?: Bookmark['kind']) =>
  withFixture(() => api<Page<Bookmark>>('/api/bookmarks', { query: { kind, limit: 100 } }), () =>
    page(fx.fxBookmarks.filter((b) => !kind || b.kind === kind)),
  );
export const toggleBookmark = (kind: Bookmark['kind'], id: string) =>
  withFixture(() => api<{ bookmarked: boolean }>('/api/bookmarks/toggle', { method: 'POST', body: { kind, id } }), () => ({
    bookmarked: !fx.fxBookmarks.some((b) => b.video_id === id || b.chapter_id === id),
  }));

// F8 doubts
export const listDoubts = (q: { chapter_id?: string; video_id?: string }) =>
  withFixture(() => api<Page<Doubt>>('/api/doubts', { query: { ...q, limit: 50 } }), () =>
    page(fx.fxDoubts.filter((d) => (!q.chapter_id || d.chapter_id === q.chapter_id) && (!q.video_id || d.video_id === q.video_id || !d.video_id))),
  );
export const askDoubt = (body: { chapter_id: string; video_id?: string; title: string; body: string; timestamp_sec?: number }) =>
  withFixture(() => api<Doubt>('/api/doubts', { method: 'POST', body }), () => ({
    ...fx.fxDoubts[1],
    id: `d-${Date.now()}`,
    ...body,
    video_id: body.video_id ?? null,
    moderation_status: 'pending' as const,
  }));
export const answerDoubt = (id: string, body: string) =>
  withFixture(() => api<Doubt>(`/api/doubts/${id}/answers`, { method: 'POST', body: { body } }), () => fx.fxDoubts[0]);
export const upvoteDoubt = (id: string) =>
  withFixture(() => api<{ upvoted: boolean; upvote_count: number }>(`/api/doubts/${id}/upvote`, { method: 'POST' }), () => ({
    upvoted: true,
    upvote_count: 13,
  }));
export const verifyAnswer = (doubtId: string, answerId: string) =>
  withFixture(() => api<{ is_teacher_verified: boolean }>(`/api/doubts/${doubtId}/verify`, { method: 'PUT', body: { answer_id: answerId } }), () => ({
    is_teacher_verified: true,
  }));
export const moderateDoubt = (id: string, status: 'approved' | 'rejected') =>
  withFixture(() => api<Doubt>(`/api/doubts/${id}/moderate`, { method: 'PUT', body: { status } }), () => ({ ...fx.fxDoubts[1], moderation_status: status }));

// F9 social
export const listGroups = () => withFixture(() => api<Page<StudyGroup>>('/api/groups'), () => page(fx.fxGroups));
export const createGroup = (name: string) =>
  withFixture(() => api<StudyGroup>('/api/groups', { method: 'POST', body: { name } }), () => ({ id: `g-${Date.now()}`, name, invite_code: 'NEW123', member_count: 1, is_owner: true }));
export const joinGroup = (invite_code: string) =>
  withFixture(() => api<StudyGroup>('/api/groups/join', { method: 'POST', body: { invite_code } }), () => ({ ...fx.fxGroups[1], invite_code }));
export const leaveGroup = (id: string) => withFixture(() => api<{ left: boolean }>(`/api/groups/${id}/leave`, { method: 'POST' }), () => ({ left: true }));
export const listDuels = () => withFixture(() => api<Page<Duel>>('/api/duels'), () => page(fx.fxDuels));
/** Challenge a member of a shared study group with your score (0-100) on a chapter. */
export const createDuel = (body: { opponent_id: string; group_id: string; chapter_slug: string; score: number }) =>
  withFixture(() => api<Duel>('/api/duels', { method: 'POST', body }), () => ({ id: `du-${Date.now()}`, opponent_name: 'Friend', chapter_slug: body.chapter_slug, status: 'pending' as const }));
export const getLeaderboard = () => withFixture(() => api<Page<LeaderboardRow>>('/api/leaderboard'), () => page(fx.fxLeaderboard));
export const setLeaderboardOptIn = (opt_in: boolean) =>
  withFixture(() => api<{ opt_in: boolean }>('/api/leaderboard/opt-in', { method: 'PUT', body: { opt_in } }), () => ({ opt_in }));

// F10 ratings / teacher comparison (old /api/ratings)
export const getMyRating = (mediaId: string, profileId: string) =>
  withFixture(
    () => api<{ rated: boolean; rating_points: number | null; feed_back: string }>(`/api/ratings/${encodeURIComponent(mediaId)}`, { query: { profile_id: profileId } }),
    () => ({ rated: false, rating_points: null, feed_back: '' }),
  );
export const submitRating = (body: { mediaId: string; profileId: string; ratingPoints: number; feedBack?: string }) =>
  withFixture(
    () => api<{ rating_points: number }>('/api/ratings', { method: 'POST', body: { media_id: body.mediaId, profile_id: body.profileId, rating_points: body.ratingPoints, feed_back: body.feedBack ?? '' } }),
    () => ({ rating_points: body.ratingPoints }),
  );
export const compareTeachers = (courseId: string) =>
  withFixture(() => api<TeacherComparisonRow[]>('/api/ratings/teachers/compare', { query: { course_id: courseId } }), () => fx.fxTeacherComparison);

// F11 weak topics
export const getWeakTopics = () =>
  withFixture(() => api<Page<WeakTopic>>('/api/weak-topics/me'), () => page(fx.fxWeakTopics));

// F12 AI tutor
export const askTutor = ({ message, video_id, chapter_id }: { message: string; video_id?: string; chapter_id?: string; timestamp_sec?: number }) =>
  withFixture(
    (): Promise<{ reply: TutorMessage; remaining?: number; limit?: number }> =>
      api<unknown>('/api/ai/tutor', { method: 'POST', body: { question: message, video_id, chapter_id } })
        .then(parseTutorAnswer)
        .then((r) => ({ reply: { role: 'assistant', content: r.answer }, remaining: r.remaining_today, limit: r.daily_limit })),
    () => ({ reply: fx.fxTutorHistory[1], remaining: 2, limit: 3 }),
  );
export const getTutorHistory = () =>
  withFixture(
    (): Promise<Page<TutorMessage>> =>
      api<unknown>('/api/ai/tutor/history')
        .then(parseTutorHistory)
        .then((r) => {
          // Oldest conversation first so the thread reads top to bottom.
          const items = [...r.items].reverse().flatMap((c) => c.messages.map((m) => ({ ...m, created_at: m.created_at ?? undefined })));
          return { total: items.length, items };
        }),
    () => page(fx.fxTutorHistory),
  );

// F13 planner
export const getPlan = () => withFixture(() => api<{ plan: StudyPlan | null }>('/api/planner').then((r) => r.plan), () => fx.fxPlan);
export const generatePlan = (body: { exam_name: string; exam_date: string; hours_per_day: number }) =>
  withFixture(() => api<{ plan: StudyPlan }>('/api/planner/generate', { method: 'POST', body }).then((r) => r.plan), () => ({ ...fx.fxPlan, ...body }));
export const toggleTask = (index: number, completed: boolean) =>
  withFixture(() => api<{ plan: StudyPlan }>(`/api/planner/tasks/${index}`, { method: 'PATCH', body: { completed } }).then((r) => r.plan), () => ({
    ...fx.fxPlan,
    weekly_schedule: fx.fxPlan.weekly_schedule.map((t) => (t.index === index ? { ...t, completed } : t)),
  }));

// F15 chapter notes PDF
export const listChapterNotes = (chapterId: string) =>
  withFixture(
    () => api<{ notes: ChapterNotePdf[] }>(`/api/chapter-notes/chapter/${chapterId}`).then((r): Page<ChapterNotePdf> => ({ total: r.notes.length, items: r.notes })),
    () => page(fx.fxChapterNotes),
  );
export const chapterNoteDownload = (id: string) =>
  withFixture(() => api<{ url: string; expires_at: string }>(`/api/chapter-notes/${id}/download`), () => ({ url: '#', expires_at: new Date().toISOString() }));

// F17 live sessions
export const listLive = () => withFixture(() => api<Page<LiveSession>>('/api/live'), () => page(fx.fxLive));
export const myLive = () => withFixture(() => api<Page<LiveSession>>('/api/live/mine'), () => page(fx.fxLive.filter((l) => l.registered)));
export const registerLive = (id: string) =>
  withFixture(() => api<LiveSession>(`/api/live/${id}/register`, { method: 'POST' }), () => ({ ...fx.fxLive.find((l) => l.id === id)!, registered: true }));
export const unregisterLive = (id: string) =>
  withFixture(() => api<{ registered: boolean }>(`/api/live/${id}/register`, { method: 'DELETE' }), () => ({ registered: false }));

// Exam mode (old /api/exam routes: questions are public, results need a student Bearer token)
export interface ExamQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}
export const getExamQuestions = (className: string) =>
  withFixture(() => api<ExamQuestion[]>(`/api/exam/questions/${encodeURIComponent(className)}`), () => fx.fxExamQuestions);
export const saveExamResult = (body: {
  examClass: string;
  totalQuestions: number;
  attempted: number;
  unattempted: number;
  correct: number;
  wrong: number;
  percentage: number;
  score: number;
}) => withFixture(() => api<unknown>('/api/exam/results', { method: 'POST', body }), () => ({ ok: true }));
/** Partner mock-test SSO link (JEE Mains / NEET). */
export const getExamSsoUrl = (examType: 'mains' | 'neet') =>
  withFixture(() => api<{ redirect_url?: string }>(`/api/exam/${examType}`), () => ({ redirect_url: '' }));
