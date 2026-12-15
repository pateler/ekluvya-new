// new file (F1). Video progress, chapter roll-up and "continue" for both sites.
//   Old-site videos (episodes / master_details): positions are written through the existing
//   watchHistoryService.updateWatchProgress, so the old continue-watching rail keeps working; the
//   chapter is MasterDetail.chapter (an episode's via its master_details_id).
//   New-site lessons: /api/v1/learner/progress keeps writing Progress and calls afterLessonProgress.
// A video counts as completed at 90% (studentProgress.service COMPLETION_RATIO).
// Every write also feeds F2 (gamificationService.recordActivity).
import mongoose from "mongoose";
import Chapter from "../models/Chapter.js";
import ChapterProgress from "../models/ChapterProgress.js";
import Episode from "../models/ShoSeriesEpisode.js";
import MasterDetail from "../models/MasterDetail.js";
import Watch from "../models/WatchDurationHistoryStudio.js";
import { Progress } from "../models/Learning.js";
import watchHistoryService from "./watchHistoryService.js";
import { COMPLETION_RATIO } from "./studentProgress.service.js";
import { durationSeconds } from "./courseUsageReport.service.js";
import { recordActivity } from "./gamificationService.js";

const PUBLISHED = 3; // MasterDetail.status: 1 draft, 2 pending, 3 published, 4 private
const MAX_MINUTES_PER_SAVE = 10; // a single save can credit at most this much watch time
const { ObjectId } = mongoose.Types;

export class ProgressError extends Error {
  constructor(message, statusCode = 422) {
    super(message);
    this.statusCode = statusCode;
  }
}

// Pure: is a position "completed" for a duration?
export const isCompleted = (positionSec, durationSec) =>
  durationSec > 0 && Number(positionSec) >= durationSec * COMPLETION_RATIO;

// Pure: watch minutes to credit for moving from `before` to `after` seconds.
export const creditedMinutes = (beforeSec, afterSec) =>
  Math.min(MAX_MINUTES_PER_SAVE, Math.max(0, (Number(afterSec) - Number(beforeSec || 0)) / 60));

/** The chapter and catalogue duration of an old-site video, or null when unknown. */
export async function resolveVideo(videoId) {
  if (!mongoose.isValidObjectId(videoId)) return null;
  const episode = await Episode.findById(videoId).select("master_details_id video_duration").lean();
  if (episode) {
    const master = episode.master_details_id
      ? await MasterDetail.findById(episode.master_details_id).select("chapter").lean()
      : null;
    return { videoId: episode._id, chapterId: master?.chapter || null, durationSec: durationSeconds(episode.video_duration) };
  }
  const master = await MasterDetail.findById(videoId).select("chapter video_duration").lean();
  if (!master) return null;
  return { videoId: master._id, chapterId: master.chapter || null, durationSec: durationSeconds(master.video_duration) };
}

// Video ids that make up an old-site chapter (episodes of its published series, else the masters).
const chapterVideoCache = new Map();
export async function chapterVideoIds(chapterId) {
  const key = String(chapterId);
  const cached = chapterVideoCache.get(key);
  if (cached && cached.expires > Date.now()) return cached.ids;
  const masters = await MasterDetail.find({ chapter: chapterId, status: PUBLISHED }).select("_id").lean();
  const masterIds = masters.map((m) => m._id);
  const episodes = masterIds.length
    ? await Episode.find({ master_details_id: { $in: masterIds } }).select("_id").lean()
    : [];
  const ids = (episodes.length ? episodes : masters).map((v) => v._id);
  if (chapterVideoCache.size > 5000) chapterVideoCache.clear();
  chapterVideoCache.set(key, { ids, expires: Date.now() + 10 * 60 * 1000 });
  return ids;
}

// Completed old-site videos of `ids` for an owner (saved position >= 90% of saved duration).
async function completedEpisodeCount(owner, ids) {
  if (!ids.length) return 0;
  const [row] = await Watch.aggregate([
    { $match: { user_id: owner.user_id, profile_id: owner.profile_id, media_id: { $in: ids } } },
    {
      $set: {
        pos: { $convert: { input: "$watched_duration", to: "double", onError: 0, onNull: 0 } },
        dur: { $convert: { input: "$video_duration", to: "double", onError: 0, onNull: 0 } },
      },
    },
    { $match: { $expr: { $and: [{ $gt: ["$dur", 0] }, { $gte: ["$pos", { $multiply: ["$dur", COMPLETION_RATIO] }] }] } } },
    { $group: { _id: "$media_id" } },
    { $count: "n" },
  ]);
  return row?.n || 0;
}

const writeChapterProgress = (owner, chapterId, contentType, { total, completed, lastVideoId, positionSec }) =>
  ChapterProgress.findOneAndUpdate(
    { ...owner, chapter_id: chapterId },
    {
      $set: {
        ...owner,
        chapter_id: chapterId,
        content_type: contentType,
        total_videos: total,
        completed_videos: Math.min(total, completed),
        percent_complete: total > 0 ? Math.min(100, Math.round((completed / total) * 100)) : 0,
        ...(lastVideoId ? { last_video_id: lastVideoId, last_position_sec: Math.round(positionSec || 0) } : {}),
        last_watched_at: new Date(),
      },
    },
    { upsert: true, new: true },
  ).lean();

const toOwnerIds = (owner) => ({
  user_id: new ObjectId(String(owner.user_id)),
  profile_id: owner.profile_id ? new ObjectId(String(owner.profile_id)) : null,
});

/**
 * PUT /api/progress/video/:videoId for old-site videos.
 * @returns {Promise<{ video_id, position_sec, duration_sec, completed, chapter, gamification }>}
 */
export async function saveVideoProgress(ownerIn, videoId, { positionSec, durationSec }) {
  const owner = toOwnerIds(ownerIn);
  if (!owner.profile_id) throw new ProgressError("profile_id is required");
  const video = await resolveVideo(videoId);
  if (!video) throw new ProgressError("Video not found", 404);

  const duration = video.durationSec || Number(durationSec) || 0;
  const position = Math.max(0, Math.min(Number(positionSec) || 0, duration || Number(positionSec) || 0));

  const before = await Watch.findOne({ ...owner, media_id: video.videoId }).select("watched_duration").lean();
  const beforeSec = Number(before?.watched_duration) || 0;

  await watchHistoryService.updateWatchProgress(String(owner.user_id), {
    media_id: String(video.videoId),
    profile_id: String(owner.profile_id),
    watched_duration: Math.round(position),
    video_duration: duration,
  });

  const completedNow = isCompleted(position, duration) && !isCompleted(beforeSec, duration);

  let chapter = null;
  if (video.chapterId) {
    const ids = await chapterVideoIds(video.chapterId);
    chapter = await writeChapterProgress(owner, video.chapterId, "episode", {
      total: ids.length,
      completed: await completedEpisodeCount(owner, ids),
      lastVideoId: video.videoId,
      positionSec: position,
    });
  }

  const gamification = await recordActivity(owner, {
    minutes: creditedMinutes(beforeSec, position),
    videosCompleted: completedNow ? 1 : 0,
  });

  return {
    video_id: String(video.videoId),
    position_sec: Math.round(position),
    duration_sec: duration,
    completed: isCompleted(position, duration),
    chapter: chapter && {
      chapter_id: String(chapter.chapter_id),
      percent_complete: chapter.percent_complete,
      completed_videos: chapter.completed_videos,
      total_videos: chapter.total_videos,
    },
    gamification: {
      xp: gamification.stat.xp,
      current_streak: gamification.stat.current_streak,
      goal_met_today: Boolean(gamification.stat.today?.goal_met),
      new_badges: gamification.newBadges,
    },
  };
}


/** GET /api/progress/chapter/:chapterId */
export async function getChapterProgress(ownerIn, chapterId) {
  if (!mongoose.isValidObjectId(chapterId)) throw new ProgressError("Chapter not found", 404);
  const owner = toOwnerIds(ownerIn);
  const row = await ChapterProgress.findOne({ ...owner, chapter_id: chapterId }).lean();

  let videos = [];
  if (!row || row.content_type === "episode") {
    const ids = await chapterVideoIds(chapterId);
    const watches = ids.length
      ? await Watch.find({ ...owner, media_id: { $in: ids } }).select("media_id watched_duration video_duration updated_at").lean()
      : [];
    videos = watches.map((w) => {
      const position = Number(w.watched_duration) || 0;
      const duration = Number(w.video_duration) || 0;
      return {
        video_id: String(w.media_id),
        position_sec: position,
        duration_sec: duration,
        completed: isCompleted(position, duration),
        last_watched_at: w.updated_at,
      };
    });
    if (!row) {
      const completed = videos.filter((v) => v.completed).length;
      return {
        chapter_id: String(chapterId),
        content_type: "episode",
        total_videos: ids.length,
        completed_videos: completed,
        percent_complete: ids.length ? Math.round((completed / ids.length) * 100) : 0,
        last_video_id: null,
        last_position_sec: 0,
        last_watched_at: null,
        videos,
      };
    }
  }
  return {
    chapter_id: String(row.chapter_id),
    content_type: row.content_type,
    total_videos: row.total_videos,
    completed_videos: row.completed_videos,
    percent_complete: row.percent_complete,
    last_video_id: row.last_video_id ? String(row.last_video_id) : null,
    last_position_sec: row.last_position_sec,
    last_watched_at: row.last_watched_at,
    videos,
  };
}

/** GET /api/progress/continue: chapters in progress, most recent first. */
export async function getContinue(ownerIn, { skip = 0, limit = 10 } = {}) {
  const owner = toOwnerIds(ownerIn);
  const filter = { ...owner, percent_complete: { $lt: 100 } };
  const [rows, total] = await Promise.all([
    ChapterProgress.find(filter).sort({ last_watched_at: -1 }).skip(skip).limit(limit).lean(),
    ChapterProgress.countDocuments(filter),
  ]);
  const chapterIds = rows.map((r) => r.chapter_id);
  const chapters = chapterIds.length ? await Chapter.find({ _id: { $in: chapterIds } }).select("title slug").lean() : [];
  const titles = new Map(chapters.map((c) => [String(c._id), c]));
  return {
    total,
    items: rows.map((r) => ({
      chapter_id: String(r.chapter_id),
      content_type: r.content_type,
      title: titles.get(String(r.chapter_id))?.title || null,
      slug: titles.get(String(r.chapter_id))?.slug || null,
      percent_complete: r.percent_complete,
      completed_videos: r.completed_videos,
      total_videos: r.total_videos,
      last_video_id: r.last_video_id ? String(r.last_video_id) : null,
      last_position_sec: r.last_position_sec,
      last_watched_at: r.last_watched_at,
    })),
  };
}
