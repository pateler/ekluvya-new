/** TanStack Query hooks over the API modules. Query keys: ['domain', ...params]. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as catalog from './catalog';
import * as learner from './learner';
import * as account from './account';
import * as roles from './roles';
import type { Bookmark, ReminderPrefs } from './types';

// Catalogue
export const useTracks = () => useQuery({ queryKey: ['tracks'], queryFn: catalog.getTracks, staleTime: 5 * 60_000 });
export const useClasses = (courseId?: string) =>
  useQuery({ queryKey: ['classes', courseId], queryFn: () => catalog.getClasses(courseId!), enabled: !!courseId, staleTime: 5 * 60_000 });
export const useSubjects = (courseId?: string, classId?: string) =>
  useQuery({ queryKey: ['subjects', courseId, classId], queryFn: () => catalog.getSubjects(courseId!, classId!), enabled: !!courseId && !!classId });
export const useChapters = (courseId?: string, classId?: string, subjectId?: string) =>
  useQuery({
    queryKey: ['chapters', courseId, classId, subjectId],
    queryFn: () => catalog.getChapters(courseId!, classId!, subjectId!),
    enabled: !!courseId && !!classId && !!subjectId,
  });
export const useProviders = (p: { courseId?: string; classId?: string; subjectId?: string; chapterId?: string }) =>
  useQuery({
    queryKey: ['providers', p.courseId, p.classId, p.subjectId, p.chapterId],
    queryFn: () => catalog.getProviders(p as Required<typeof p>),
    enabled: !!(p.courseId && p.classId && p.subjectId && p.chapterId),
  });
export const useVideo = (id?: string) => useQuery({ queryKey: ['video', id], queryFn: () => catalog.getVideoDetails(id!), enabled: !!id });
export const useSearch = (q: string, type?: 'course' | 'chapter' | 'video') =>
  useQuery({ queryKey: ['search', q, type], queryFn: () => catalog.search(q, type), enabled: q.trim().length > 1, staleTime: 60_000 });

// Session
export const useSession = () => useQuery({ queryKey: ['me'], queryFn: account.getMe, retry: false, staleTime: 5 * 60_000 });
// Learner (F1–F17)
export const useContinue = () => useQuery({ queryKey: ['continue'], queryFn: () => learner.getContinue() });
export const useChapterProgress = (chapterId?: string) =>
  useQuery({ queryKey: ['chapter-progress', chapterId], queryFn: () => learner.getChapterProgress(chapterId!), enabled: !!chapterId });
export const useGamification = () => useQuery({ queryKey: ['gamification'], queryFn: learner.getGamification });
export const useBadges = () => useQuery({ queryKey: ['badges'], queryFn: learner.getBadges });
export const useWeakTopics = () => useQuery({ queryKey: ['weak-topics'], queryFn: learner.getWeakTopics });
export const useFlashcards = () => useQuery({ queryKey: ['flashcards'], queryFn: learner.getFlashcardsToday });
export const usePlan = () => useQuery({ queryKey: ['plan'], queryFn: learner.getPlan });
export const useLive = () => useQuery({ queryKey: ['live'], queryFn: learner.listLive });
export const useNotes = (q: { video_id?: string; chapter_id?: string } = {}) => useQuery({ queryKey: ['notes', q], queryFn: () => learner.listNotes(q) });
export const useBookmarks = (kind?: Bookmark['kind']) => useQuery({ queryKey: ['bookmarks', kind], queryFn: () => learner.listBookmarks(kind) });
export const useDoubts = (q: { chapter_id?: string; video_id?: string }) =>
  useQuery({ queryKey: ['doubts', q], queryFn: () => learner.listDoubts(q), enabled: !!(q.chapter_id || q.video_id) });
export const useQuickChecks = (videoId?: string) =>
  useQuery({ queryKey: ['quick-checks', videoId], queryFn: () => learner.getQuickChecks(videoId!), enabled: !!videoId });
export const useReminderPrefs = () => useQuery({ queryKey: ['reminders'], queryFn: learner.getReminderPrefs });
export const useGroups = () => useQuery({ queryKey: ['groups'], queryFn: learner.listGroups });
export const useDuels = () => useQuery({ queryKey: ['duels'], queryFn: learner.listDuels });
export const useLeaderboard = () => useQuery({ queryKey: ['leaderboard'], queryFn: learner.getLeaderboard });
export const useTutorHistory = () => useQuery({ queryKey: ['tutor'], queryFn: learner.getTutorHistory });
export const useTeacherComparison = (courseId?: string) =>
  useQuery({ queryKey: ['teacher-compare', courseId], queryFn: () => learner.compareTeachers(courseId!), enabled: !!courseId });
export const useChapterNotes = (chapterId?: string) =>
  useQuery({ queryKey: ['chapter-notes', chapterId], queryFn: () => learner.listChapterNotes(chapterId!), enabled: !!chapterId });

export function useToggleBookmark() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ kind, id }: { kind: Bookmark['kind']; id: string }) => learner.toggleBookmark(kind, id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['bookmarks'] }),
  });
}
export function useUpdateReminders() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Partial<ReminderPrefs>) => learner.updateReminderPrefs(body),
    onSuccess: (data) => qc.setQueryData(['reminders'], data),
  });
}
export function useLiveRegistration() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, register }: { id: string; register: boolean }) => (register ? learner.registerLive(id) : learner.unregisterLive(id)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['live'] }),
  });
}

export const useChildren = () => useQuery({ queryKey: ['children'], queryFn: roles.getChildren });
export const useSchoolAnalytics = () => useQuery({ queryKey: ['school-analytics'], queryFn: roles.getSchoolAnalytics });
export const useOttUsage = (q: { from?: string; to?: string; className?: string }) => useQuery({ queryKey: ['ott-usage', q], queryFn: () => roles.getOttUsage(q) });
export const useLeads = () => useQuery({ queryKey: ['leads'], queryFn: roles.listLeads });
export const useCoupons = () => useQuery({ queryKey: ['coupons'], queryFn: roles.listCoupons });
export const useUsers = () => useQuery({ queryKey: ['users'], queryFn: roles.listUsers });
export const useModerationQueue = () => useQuery({ queryKey: ['moderation'], queryFn: roles.listModerationQueue });
