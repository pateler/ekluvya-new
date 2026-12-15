/** Catalogue: old backend /api/home/*, /api/videos/*, /api/search (F16). Ported from old src/services/api.ts. */
import { api, withFixture } from './http';
import { parseTracks, toTracks } from './parse';
import type { CatalogChapter, CatalogClass, CatalogSubject, CatalogVideo, ProviderChannel, SearchHit } from './types';
import { fxChapters, fxClasses, fxProviders, fxSearch, fxSubjects, fxTracks } from './fixtures/catalog';

const PROVIDERS_PER_REQUEST = 10;

export const getTracks = () =>
  withFixture(
    () => api<unknown>('/api/home/get-home-data', { query: { limit: 10 } }).then(parseTracks).then(toTracks),
    () => fxTracks,
  );

export const getClasses = (courseId: string) =>
  withFixture(
    async () => (await api<{ data: CatalogClass[] }>('/api/home/classes', { query: { courseId, page: 1, limit: 50, is_pagination: true } })).data ?? [],
    () => fxClasses,
  );

export const getSubjects = (courseId: string, classId: string) =>
  withFixture(
    async () =>
      (await api<{ data: CatalogSubject[] }>('/api/home/subjects', { query: { courseId, classId, page: 1, limit: 50, is_pagination: true } })).data ?? [],
    () => fxSubjects,
  );

export const getChapters = (courseId: string, classId: string, subjectId: string) =>
  withFixture(
    async () =>
      (await api<{ chapterList: CatalogChapter[] }>('/api/home/all/chapterlist', { query: { courseId, subjectId, classId } })).chapterList ?? [],
    () => fxChapters,
  );

/** Provider rows for a chapter (old AllCourses: /home/channel-list). Videos sorted by episode index / order. */
export const getProviders = (p: { courseId: string; classId: string; subjectId: string; chapterId: string; insideLimit?: number }) =>
  withFixture(
    async () => {
      const res = await api<{ data: ProviderChannel[] }>('/api/home/channel-list', {
        query: { ...p, limit: PROVIDERS_PER_REQUEST, inside_limit: p.insideLimit ?? 12, page: 1 },
      });
      return (res.data ?? []).map((c) => ({
        ...c,
        data: [...(c.data ?? [])].sort((a, b) => (a.episode_index ?? 0) - (b.episode_index ?? 0)),
      }));
    },
    () => fxProviders,
  );

/** All partner rows of one chapter (old player list: /home/channel-list with only the chapter id). */
export const getChapterRows = (chapterId: string) =>
  api<{ data?: ProviderChannel[] }>('/api/home/channel-list', { query: { chapterId, limit: 20, inside_limit: 50, page: 1 } }).then((r) =>
    (r.data ?? []).map((c) => ({ ...c, data: [...(c.data ?? [])].sort((a, b) => (a.episode_index ?? 0) - (b.episode_index ?? 0)) })),
  );

export const getVideoDetails = (mediaId: string) =>
  withFixture(
    () =>
      api<CatalogVideo & { chapter_id?: string; provider?: string; chapter_title?: string; master_details_id?: { chapter?: { _id?: string; title?: string; name?: string } } }>(
        `/api/videos/details/${encodeURIComponent(mediaId)}`,
      ).then((v) => {
        // The old route nests the chapter under master_details_id.
        const chapter = v.master_details_id?.chapter;
        return { ...v, chapter_id: v.chapter_id ?? chapter?._id, chapter_title: v.chapter_title ?? chapter?.title ?? chapter?.name };
      }),
    () => {
      const provider = fxProviders.find((p) => p.data.some((x) => x._id === mediaId)) ?? fxProviders[0];
      const video = provider.data.find((x) => x._id === mediaId) ?? provider.data[0];
      return { ...video, chapter_id: 'ch-1', provider: provider.title, chapter_title: 'Mathematical Tools' };
    },
  );

/** Playable URL: the stream endpoint redirects to a signed HLS playlist (old videoPlayerService). */
export const streamUrl = (mediaId: string) => `/api/videos/stream/${encodeURIComponent(mediaId)}`;

/** F16 search (/api/search?q=&type=) normalised into hits. */
export const search = (q: string, type?: 'course' | 'chapter' | 'video') =>
  withFixture(
    async (): Promise<SearchHit[]> => {
      const res = await api<{
        courses?: { items: { id: string; title: string; slug?: string }[] };
        chapters?: { items: { id: string; title: string; slug?: string }[] };
        videos?: { items: { id: string; title: string; slug?: string; duration?: string }[] };
      }>('/api/search', { query: { q, type } });
      return [
        ...(res.courses?.items ?? []).map((c) => ({ ...c, kind: 'course' as const, href: `/home/courses?course=${c.id}` })),
        ...(res.chapters?.items ?? []).map((c) => ({ ...c, kind: 'chapter' as const, href: `/home/courses?chapter=${c.id}` })),
        ...(res.videos?.items ?? []).map((v) => ({ ...v, kind: 'video' as const, href: `/app/watch/v/${v.id}`, subtitle: v.duration })),
      ];
    },
    () => fxSearch(q).filter((h) => !type || h.kind === type),
  );

/** "9:41" / "01:29:13" / "581" -> seconds. */
export function durationToSec(value: string | number | undefined): number {
  if (typeof value === 'number') return value;
  if (!value) return 0;
  const parts = String(value).split(':').map(Number);
  if (parts.some((n) => Number.isNaN(n))) return 0;
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}

const CDN_URL = ((import.meta.env.VITE_CDN_URL as string | undefined) ?? '').replace(/\/+$/, '');
type ThumbSet = { default?: { to?: string; tp?: string } };
/** Old-site rule: new_thumbnail_images (or thumbnail_list[0].images) → default.to, else .tp, joined to the CDN base. */
export function thumbnailOf(video: CatalogVideo): string | undefined {
  const direct = (video as { thumbnail_image?: string }).thumbnail_image;
  const first = video.thumbnail_list?.[0];
  if (typeof first === 'string') return first;
  if (direct) return /^https?:\/\//.test(direct) ? direct : CDN_URL ? `${CDN_URL}/${direct.replace(/^\//, '')}` : undefined;
  const sets = [video.new_thumbnail_images as ThumbSet | undefined, (first as { images?: ThumbSet } | undefined)?.images];
  const rel = sets.map((s) => s?.default?.to || s?.default?.tp).find(Boolean) ?? first?.url ?? first?.image;
  if (!rel) return undefined;
  if (/^https?:\/\//.test(rel)) return rel;
  return CDN_URL ? `${CDN_URL}/${rel.replace(/^\//, '')}` : undefined;
}
