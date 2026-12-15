// new file. Chapter completion for My Learning, PURE (unit-tested in tests/chapterCompletion.test.js).
// Fixes the reference screens' "400%" / "4 of 1 videos": those counted watch EVENTS against a stale
// denominator. Here a chapter's denominator is the videos currently in it, the numerator counts each of those
// videos at most once (completed = best position >= 90% of its duration), and the percentage is clamped.
import { COMPLETION_RATIO } from "../studentProgress.service.js";
import { durationSeconds } from "../courseUsageReport.service.js";

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/** Seconds from a stored position or duration ("754", "754.2" or "00:12:34"); 0 when unusable. */
export const toSeconds = (v) => num(v) || durationSeconds(v) || 0;

/**
 * Best watch state per video from raw watch rows (any number of rows / events per video).
 * @param rows [{ media_id, watched_duration, video_duration, updated_at }]
 * @param catalogueDurations Map(videoId -> seconds) used when a row has no usable duration
 * @returns Map(videoId -> { positionSec, durationSec, completed, lastWatchedAt })
 */
export function bestWatchByVideo(rows, catalogueDurations = new Map()) {
  const out = new Map();
  for (const row of rows || []) {
    const id = String(row.media_id);
    const duration = toSeconds(row.video_duration) || catalogueDurations.get(id) || 0;
    const position = Math.min(toSeconds(row.watched_duration), duration || Infinity);
    const prev = out.get(id);
    const at = row.updated_at ? new Date(row.updated_at) : null;
    const next = {
      positionSec: Math.max(prev?.positionSec || 0, position),
      durationSec: Math.max(prev?.durationSec || 0, duration),
      lastWatchedAt: prev?.lastWatchedAt && (!at || prev.lastWatchedAt > at) ? prev.lastWatchedAt : at,
    };
    next.completed = next.durationSec > 0 && next.positionSec >= next.durationSec * COMPLETION_RATIO;
    out.set(id, next);
  }
  return out;
}

export const clampPercent = (done, total) => (total > 0 ? Math.max(0, Math.min(100, Math.round((done / total) * 100))) : 0);

/**
 * One chapter's completion.
 * @param videoIds ids of the videos currently in the chapter (the denominator)
 * @param watch Map from bestWatchByVideo
 */
export function chapterCompletion(videoIds, watch) {
  const ids = [...new Set((videoIds || []).map(String))];
  let videosDone = 0;
  let started = false;
  let lastWatchedAt = null;
  for (const id of ids) {
    const w = watch.get(id);
    if (!w) continue;
    started = true;
    if (w.completed) videosDone += 1;
    if (w.lastWatchedAt && (!lastWatchedAt || w.lastWatchedAt > lastWatchedAt)) lastWatchedAt = w.lastWatchedAt;
  }
  const videosTotal = ids.length;
  const state = !started ? "not_started" : videosTotal > 0 && videosDone === videosTotal ? "completed" : "in_progress";
  return { videosDone, videosTotal, percent: clampPercent(videosDone, videosTotal), state, lastWatchedAt };
}

const STATES = new Set(["in_progress", "completed", "not_started"]);

/** Filter + sort + group rows by subject (subjects keep their syllabus order). */
export function groupChapterRows(rows, { subject, state = "all", sort = "recent" } = {}) {
  let list = rows.filter((r) => (!subject || r.subjectRef === subject) && (!STATES.has(state) || r.state === state));
  const bySyllabus = (a, b) => (a.subjectOrder ?? 0) - (b.subjectOrder ?? 0) || (a.number ?? 1e9) - (b.number ?? 1e9) || a.title.localeCompare(b.title);
  const time = (r) => (r.lastWatchedAt ? new Date(r.lastWatchedAt).getTime() : 0);
  if (sort === "progress") list = [...list].sort((a, b) => b.percent - a.percent || bySyllabus(a, b));
  else if (sort === "syllabus") list = [...list].sort(bySyllabus);
  else list = [...list].sort((a, b) => time(b) - time(a) || bySyllabus(a, b));
  const totals = {
    chapters: rows.length,
    completed: rows.filter((r) => r.state === "completed").length,
    inProgress: rows.filter((r) => r.state === "in_progress").length,
    notStarted: rows.filter((r) => r.state === "not_started").length,
  };
  return { list, totals };
}
