/** Old-site watch history (/api/watch-history), the source of "Continue watching" on the old app. */
import { api, legacyToken } from './http';

export interface HistoryRow {
  media_id: string;
  watched_duration?: number | string;
}
export const getWatchHistory = (profileId: string) =>
  api<{ data?: HistoryRow[] }>('/api/watch-history', {
    query: { watch_type: 'continue_watch', is_promo: 'true', profile_id: profileId },
  }).then((r) => r.data ?? []);

export interface ProgressBody {
  profile_id: string;
  media_id: string;
  watched_duration: number;
  video_duration: number;
  play_time: number;
  title: string;
  chapter_title?: string;
  provider_name?: string;
}
/** keepalive lets the last save outlive the page while still carrying the Authorization header. */
export function saveWatchHistory(body: ProgressBody) {
  const token = legacyToken();
  return fetch('/api/watch-history/progress', {
    method: 'POST',
    keepalive: true,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  }).catch(() => undefined);
}
