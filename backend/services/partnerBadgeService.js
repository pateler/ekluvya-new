// services/partnerBadgeService.js
//
// Most Watched / Most Loved for the partner rows of one chapter (see the PFBs).
// Scoring, ranking and display are separate steps:
//   computeStats()          -> per partner: LovedScore, rating count, NWT, viewers
//   rankChapterChannels()   -> row order + badge flags + star fields
//   applyPartnerBadges()    -> what getChannelList calls (cached, never blocks for long)
import mongoose from "mongoose";
import Rating from "../models/Rating.js";
import WatchDurationHistoryStudio from "../models/WatchDurationHistoryStudio.js";

const envInt = (name, fallback) => {
  const value = Number.parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
};

const CONFIG = {
  // Most Loved PFB §10: "minimum rating-count threshold" (no number given) —
  // total ratings a partner needs in the chapter before it can get the badge.
  minRatings: envInt("MOST_LOVED_MIN_RATINGS", 1),
  // Most Watched PFB §6: "If Σ Unique Viewers < Minimum Threshold, do not compute
  // or display" (no number given) — unique viewers a partner needs in the chapter.
  minViewers: envInt("MOST_WATCHED_MIN_VIEWERS", 1),
  // Most Watched: the first X seconds of every view are ignored (click-and-drop).
  ignoreSeconds: envInt("MOST_WATCHED_IGNORE_SECONDS", 10),
  // Most Watched: a video needs at least this many viewers to count at all.
  minVideoViewers: envInt("MOST_WATCHED_MIN_VIDEO_VIEWERS", 1),
  // How long computed stats are served before a background refresh.
  cacheTtlMs: envInt("PARTNER_BADGE_CACHE_TTL_MS", 10 * 60 * 1000),
  // On a cold cache, how long the chapter API waits before answering without badges.
  coldWaitMs: envInt("PARTNER_BADGE_COLD_WAIT_MS", 1500),
};
const MAX_CACHE_ENTRIES = 2000;

export const BADGE = {
  MOST_WATCHED: "most_watched",
  MOST_LOVED: "most_loved",
};

export const isEkluvyaChannel = (title) =>
  String(title || "").trim().toLowerCase() === "ekluvya";

const toObjectIds = (ids) =>
  [...new Set(ids.map(String))]
    .filter((id) => mongoose.Types.ObjectId.isValid(id))
    .map((id) => new mongoose.Types.ObjectId(id));

// ── Scoring ──────────────────────────────────────────────────────────────────

// Per video: sum and count of star ratings. A student's latest rating per video is
// the one that counts, so older duplicate rows in the collection don't inflate it.
const aggregateRatings = async (videoIds) => {
  if (!videoIds.length) return new Map();
  const rows = await Rating.aggregate([
    {
      $match: {
        master_details_id: { $in: videoIds },
        is_active: { $ne: false },
        is_archived: { $ne: true },
        rating_points: { $gte: 1, $lte: 5 },
      },
    },
    { $sort: { updated_at: -1 } },
    {
      $group: {
        _id: { v: "$master_details_id", u: "$user_id", p: "$profile_id" },
        points: { $first: "$rating_points" },
      },
    },
    {
      $group: {
        _id: "$_id.v",
        sum: { $sum: "$points" },
        count: { $sum: 1 },
      },
    },
  ]);
  return new Map(
    rows.map((row) => [String(row._id), { sum: row.sum, count: row.count }]),
  );
};

// Per video: sum of per-view attention ratios and the number of unique viewers.
// One history row exists per user × profile × video, so a row is one viewer.
// ratio = (watched − ignored seconds) / duration, clamped to [0, 1].
// Views that never got past the ignored seconds are not counted as viewers.
const aggregateWatch = async (videoIds) => {
  if (!videoIds.length) return new Map();
  const ignore = CONFIG.ignoreSeconds;
  const toDouble = (field) => ({
    $convert: { input: field, to: "double", onError: 0, onNull: 0 },
  });
  const rows = await WatchDurationHistoryStudio.aggregate([
    { $match: { media_id: { $in: videoIds } } },
    {
      $project: {
        media_id: 1,
        w: toDouble("$watched_duration"),
        d: toDouble("$video_duration"),
      },
    },
    { $match: { d: { $gt: 0 }, w: { $gt: ignore } } },
    {
      $project: {
        media_id: 1,
        ratio: {
          $min: [
            1,
            {
              $divide: [
                { $max: [0, { $subtract: [{ $min: ["$w", "$d"] }, ignore] }] },
                "$d",
              ],
            },
          ],
        },
      },
    },
    {
      $group: {
        _id: "$media_id",
        sumRatio: { $sum: "$ratio" },
        viewers: { $sum: 1 },
      },
    },
  ]);
  return new Map(
    rows.map((row) => [
      String(row._id),
      { sumRatio: row.sumRatio, viewers: row.viewers },
    ]),
  );
};

/**
 * @param {Map<string, string[]>} videoIdsByChannel  channelId -> ids of its videos in the chapter
 * @returns {Promise<Map<string, {lovedScore:number|null, ratingCount:number, nwt:number|null, viewers:number}>>}
 *
 * LovedScore = Σ(Ri × Ni) / Σ Ni            (Ri = avg stars of video i, Ni = its rating count)
 * NWT_i      = Σ ratio / viewers_i          (= total watch time / (duration × unique viewers))
 * NWT        = Σ(NWT_i × viewers_i) / Σ viewers_i
 */
const computeStats = async (videoIdsByChannel) => {
  const allIds = toObjectIds([...videoIdsByChannel.values()].flat());
  const [ratingByVideo, watchByVideo] = await Promise.all([
    aggregateRatings(allIds),
    aggregateWatch(allIds),
  ]);

  const stats = new Map();
  for (const [channelId, ids] of videoIdsByChannel) {
    let ratingSum = 0;
    let ratingCount = 0;
    let ratioSum = 0;
    let viewers = 0;
    for (const id of new Set(ids.map(String))) {
      const rating = ratingByVideo.get(id);
      if (rating) {
        ratingSum += rating.sum; // = Ri × Ni
        ratingCount += rating.count; // = Ni
      }
      const watch = watchByVideo.get(id);
      if (watch && watch.viewers >= CONFIG.minVideoViewers) {
        ratioSum += watch.sumRatio; // = NWT_i × viewers_i
        viewers += watch.viewers;
      }
    }
    stats.set(String(channelId), {
      lovedScore: ratingCount ? ratingSum / ratingCount : null,
      ratingCount,
      nwt: viewers ? ratioSum / viewers : null,
      viewers,
    });
  }
  return stats;
};

// ── Cache ───────────────────────────────────────────────────────────────────
// Keys are "chapterId|courseId|classId|subjectId". Saving a rating bumps the
// chapter's generation, so a computation that started before the save can't put
// its (pre-rating) result back into the cache.

const cache = new Map(); // key -> { stats, expires }
const inFlight = new Map(); // key -> { promise, gen }
const generations = new Map(); // chapterId -> number

const chapterOfKey = (key) => key.split("|")[0];
const generationOf = (key) => generations.get(chapterOfKey(key)) || 0;

const refresh = (key, videoIdsByChannel) => {
  const gen = generationOf(key);
  const running = inFlight.get(key);
  if (running && running.gen === gen) return running.promise;

  const promise = computeStats(videoIdsByChannel)
    .then((stats) => {
      if (generationOf(key) === gen) {
        if (!cache.has(key) && cache.size >= MAX_CACHE_ENTRIES) {
          cache.delete(cache.keys().next().value);
        }
        cache.set(key, { stats, expires: Date.now() + CONFIG.cacheTtlMs });
      }
      return stats;
    })
    .finally(() => {
      if (inFlight.get(key)?.promise === promise) inFlight.delete(key);
    });
  inFlight.set(key, { promise, gen });
  return promise;
};

/**
 * Fresh cached stats are returned at once. Missing or expired stats are computed
 * now, waiting at most coldWaitMs; if that isn't enough, the expired stats (or null
 * when there are none) are returned and the computation fills the cache for the
 * next request.
 */
export const getChapterPartnerStats = async (key, videoIdsByChannel) => {
  const cached = cache.get(key);
  if (cached && cached.expires > Date.now()) return cached.stats;

  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve(null), CONFIG.coldWaitMs);
  });
  const pending = refresh(key, videoIdsByChannel).catch((error) => {
    console.error("Partner badge computation failed:", error);
    return null;
  });
  const stats = await Promise.race([pending, timeout]);
  clearTimeout(timer);
  return stats ?? cached?.stats ?? null;
};

/**
 * Marks a chapter's cached stats (every course/class/subject filter of it) as
 * expired, so the next chapter listing recomputes them. Called when a student saves
 * a rating. The expired stats stay as a fallback in case recomputing is slow.
 */
export const invalidateChapterStats = (chapterId) => {
  if (!chapterId) return;
  const id = String(chapterId);
  generations.set(id, (generations.get(id) || 0) + 1);
  const prefix = `${id}|`;
  for (const [key, entry] of cache) {
    if (key.startsWith(prefix)) entry.expires = 0;
  }
};

// ── Ranking + display ───────────────────────────────────────────────────────

const titleOf = (channel) => String(channel?.title || "");

// The single best channel by score; ties go to more data, then to the title.
const pickBest = (candidates, scoreOf, volumeOf) =>
  candidates.reduce((best, channel) => {
    if (!best) return channel;
    const diff = scoreOf(channel) - scoreOf(best);
    if (diff !== 0) return diff > 0 ? channel : best;
    const volumeDiff = volumeOf(channel) - volumeOf(best);
    if (volumeDiff !== 0) return volumeDiff > 0 ? channel : best;
    return titleOf(channel).localeCompare(titleOf(best)) < 0 ? channel : best;
  }, null);

/**
 * Row order:
 *   1. Ekluvya (pinned, but can still win a badge)
 *   2. Most Watched partner
 *   3. Most Loved partner (skipped if it's the same row as 2)
 *   4. Everyone else by descending NWT; partners without enough data last, by title
 *
 * Every row gets: rating_avg (1 decimal, null when unrated), rating_count,
 * is_most_watched, is_most_loved, badges[]. With stats === null the rows keep
 * the default order (Ekluvya, then by title) and carry no badges.
 */
export const rankChapterChannels = (channels, stats) => {
  const statOf = (channel) => stats?.get(String(channel._id)) || null;
  const hasEnoughWatch = (channel) => {
    const s = statOf(channel);
    return !!s && s.nwt !== null && s.viewers >= CONFIG.minViewers;
  };
  const hasEnoughRatings = (channel) => {
    const s = statOf(channel);
    return !!s && s.lovedScore !== null && s.ratingCount >= CONFIG.minRatings;
  };

  // A badge compares partners, so a chapter with a single partner gets none.
  const canAward = !!stats && channels.length >= 2;
  const mostWatched = canAward
    ? pickBest(
        channels.filter(hasEnoughWatch),
        (c) => statOf(c).nwt,
        (c) => statOf(c).viewers,
      )
    : null;
  const mostLoved = canAward
    ? pickBest(
        channels.filter(hasEnoughRatings),
        (c) => statOf(c).lovedScore,
        (c) => statOf(c).ratingCount,
      )
    : null;

  const byNwt = (a, b) => {
    const na = hasEnoughWatch(a) ? statOf(a).nwt : -1;
    const nb = hasEnoughWatch(b) ? statOf(b).nwt : -1;
    if (nb !== na) return nb - na;
    return titleOf(a).localeCompare(titleOf(b));
  };

  const pinned = channels.filter((c) => isEkluvyaChannel(c.title));
  const featured = [...new Set([mostWatched, mostLoved])].filter(
    (c) => c && !isEkluvyaChannel(c.title),
  );
  const rest = channels
    .filter((c) => !isEkluvyaChannel(c.title) && !featured.includes(c))
    .sort(byNwt);

  return [...pinned, ...featured, ...rest].map((channel) => {
    const s = statOf(channel);
    const isMostWatched = channel === mostWatched;
    const isMostLoved = channel === mostLoved;
    const badges = [];
    if (isMostWatched) badges.push(BADGE.MOST_WATCHED);
    if (isMostLoved) badges.push(BADGE.MOST_LOVED);
    return {
      ...channel,
      rating_avg:
        s && s.ratingCount > 0 ? Math.round(s.lovedScore * 10) / 10 : null,
      rating_count: s?.ratingCount || 0,
      is_most_watched: isMostWatched,
      is_most_loved: isMostLoved,
      badges,
    };
  });
};

/**
 * Entry point for getChannelList.
 * @param {object[]} channels               partner rows for one chapter (each has _id, title)
 * @param {Map<string, string[]>} videoIdsByChannel  channelId -> video ids (episode ids,
 *                                          single-video master ids and series master ids)
 * @param {string} cacheKey                 identifies the chapter query (chapter + filters)
 */
export const applyPartnerBadges = async (
  channels,
  videoIdsByChannel,
  cacheKey,
) => {
  let stats = null;
  try {
    stats = await getChapterPartnerStats(cacheKey, videoIdsByChannel);
  } catch (error) {
    console.error("Partner badges unavailable:", error);
  }
  return rankChapterChannels(channels, stats);
};
