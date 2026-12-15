// services/ratingService.js
//
// A student's star rating for one video, as given from the player.
// One rating per user × profile × video; rating again replaces the earlier one.
import mongoose from "mongoose";
import Rating from "../models/Rating.js";
import Profile from "../models/Profile.js";
import MasterDetail from "../models/MasterDetail.js";
import ShoSeriesEpisode from "../models/ShoSeriesEpisode.js";
import { invalidateChapterStats } from "./partnerBadgeService.js";

const MAX_FEEDBACK_LENGTH = 500;

const { ObjectId } = mongoose.Types;
const isObjectIdString = (value) =>
  typeof value === "string" && /^[a-f\d]{24}$/i.test(value);

export class RatingError extends Error {
  constructor(statusCode, message, code) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

const assertIds = ({ profile_id, media_id }) => {
  if (!isObjectIdString(profile_id)) {
    throw new RatingError(400, "A valid profile_id is required", "BAD_PROFILE");
  }
  if (!isObjectIdString(media_id)) {
    throw new RatingError(400, "A valid media_id is required", "BAD_MEDIA");
  }
};

const assertProfileOwner = async (userId, profileId) => {
  const profile = await Profile.findOne({
    _id: new ObjectId(profileId),
    user_id: new ObjectId(String(userId)),
  })
    .select("_id")
    .lean();
  if (!profile) {
    throw new RatingError(403, "This profile does not belong to you", "PROFILE_MISMATCH");
  }
};

// The id the player plays is an episode id (series) or a master id (single video).
const resolveRatedVideo = async (mediaId) => {
  const id = new ObjectId(mediaId);
  const episode = await ShoSeriesEpisode.findById(id)
    .select("master_details_id studio_id")
    .lean();
  if (episode) {
    const master = episode.master_details_id
      ? await MasterDetail.findById(episode.master_details_id)
          .select("studio_id chapter")
          .lean()
      : null;
    return {
      sho_type: 2,
      studio_id: episode.studio_id || master?.studio_id || null,
      chapter_id: master?.chapter ? String(master.chapter) : null,
    };
  }

  const master = await MasterDetail.findById(id)
    .select("sho_type studio_id chapter")
    .lean();
  if (master) {
    return {
      sho_type: master.sho_type || 1,
      studio_id: master.studio_id || null,
      chapter_id: master.chapter ? String(master.chapter) : null,
    };
  }

  throw new RatingError(404, "Video not found", "VIDEO_NOT_FOUND");
};

const findLatestRating = (userId, profileId, mediaId) =>
  Rating.findOne({
    user_id: new ObjectId(String(userId)),
    profile_id: new ObjectId(profileId),
    master_details_id: new ObjectId(mediaId),
    is_archived: { $ne: true },
  })
    .sort({ updated_at: -1 })
    .lean();

class RatingService {
  /** The student's own rating for a video (null when not rated yet). */
  async getMyRating(userId, { profile_id, media_id }) {
    assertIds({ profile_id, media_id });
    await assertProfileOwner(userId, profile_id);

    const rating = await findLatestRating(userId, profile_id, media_id);
    return {
      media_id,
      rated: !!rating,
      rating_points: rating?.rating_points ?? null,
      feed_back: rating?.feed_back || "",
    };
  }

  /** Saves (or replaces) the student's rating. No minimum watch time is required. */
  async submitRating(userId, { profile_id, media_id, rating_points, feed_back }) {
    assertIds({ profile_id, media_id });

    const points = Number(rating_points);
    if (!Number.isInteger(points) || points < 1 || points > 5) {
      throw new RatingError(400, "rating_points must be a whole number from 1 to 5", "BAD_RATING");
    }
    const feedback =
      typeof feed_back === "string" ? feed_back.trim().slice(0, MAX_FEEDBACK_LENGTH) : "";

    await assertProfileOwner(userId, profile_id);
    const video = await resolveRatedVideo(media_id);

    const userObjectId = new ObjectId(String(userId));
    const profileObjectId = new ObjectId(profile_id);
    const mediaObjectId = new ObjectId(media_id);

    const existing = await findLatestRating(userId, profile_id, media_id);

    // Update the student's latest row if there is one (older duplicates are left
    // alone and ignored by the aggregation), otherwise insert a new row.
    const filter = existing
      ? { _id: existing._id }
      : {
          user_id: userObjectId,
          profile_id: profileObjectId,
          master_details_id: mediaObjectId,
        };

    const saved = await Rating.findOneAndUpdate(
      filter,
      {
        $set: {
          rating_points: points,
          feed_back: feedback,
          sho_type: video.sho_type,
          studio_id: video.studio_id,
          is_active: true,
          is_archived: false,
        },
      },
      {
        upsert: true,
        returnDocument: "after",
        runValidators: true,
        setDefaultsOnInsert: true,
      },
    ).lean();

    // The chapter's partner stars/badges include this rating on the next listing.
    invalidateChapterStats(video.chapter_id);

    return {
      _id: saved._id,
      media_id,
      chapter_id: video.chapter_id,
      rating_points: saved.rating_points,
      feed_back: saved.feed_back,
      updated_at: saved.updated_at,
      is_new: !existing,
    };
  }
}

export default new RatingService();

// ---------------------------------------------------------------------------
// F10 addition (nothing above changed). Teacher comparison for a course.
// Teachers are the video providers (MasterDetail.provider -> Studio). Each teacher's score is a
// Bayesian average: (PRIOR_WEIGHT * courseMean + sum of stars) / (PRIOR_WEIGHT + n), so a teacher
// with two 5-star ratings does not outrank one with two hundred 4.8s. The recommended teacher is
// the best score with at least MIN_RATINGS_FOR_BADGE ratings.
// ---------------------------------------------------------------------------
export const PRIOR_WEIGHT = 5;
export const MIN_RATINGS_FOR_BADGE = 3;

// Pure: Bayesian score rounded to 2 decimals.
export const bayesianScore = (sum, count, priorMean, priorWeight = PRIOR_WEIGHT) =>
  Number(((priorWeight * priorMean + sum) / (priorWeight + count)).toFixed(2));

export async function getTeacherComparison(courseId) {
  const masters = await MasterDetail.find({ course: new ObjectId(String(courseId)) }).select("_id provider").lean();
  if (!masters.length) return { course_id: String(courseId), course_mean: null, teachers: [] };
  const providerOf = new Map(masters.map((m) => [String(m._id), m.provider ? String(m.provider) : null]));

  const rows = await Rating.aggregate([
    {
      $match: {
        master_details_id: { $in: masters.map((m) => m._id) },
        is_archived: { $ne: true },
        moderation_status: { $ne: "flagged" },
      },
    },
    { $group: { _id: "$master_details_id", sum: { $sum: "$rating_points" }, count: { $sum: 1 } } },
  ]);

  const byTeacher = new Map();
  let totalSum = 0;
  let totalCount = 0;
  for (const row of rows) {
    const teacherId = providerOf.get(String(row._id));
    if (!teacherId) continue;
    const acc = byTeacher.get(teacherId) || { sum: 0, count: 0, videos: 0 };
    acc.sum += row.sum;
    acc.count += row.count;
    acc.videos += 1;
    byTeacher.set(teacherId, acc);
    totalSum += row.sum;
    totalCount += row.count;
  }
  const courseMean = totalCount ? totalSum / totalCount : 4;

  const studios = byTeacher.size
    ? await mongoose.model("Studio").find({ _id: { $in: [...byTeacher.keys()] } }).select("name slug").lean()
    : [];
  const studioMap = new Map(studios.map((s) => [String(s._id), s]));

  const teachers = [...byTeacher.entries()]
    .map(([teacherId, acc]) => ({
      teacher_id: teacherId,
      name: studioMap.get(teacherId)?.name || null,
      slug: studioMap.get(teacherId)?.slug || null,
      ratings_count: acc.count,
      rated_videos: acc.videos,
      average: Number((acc.sum / acc.count).toFixed(2)),
      score: bayesianScore(acc.sum, acc.count, courseMean),
      recommended: false,
    }))
    .sort((a, b) => b.score - a.score || b.ratings_count - a.ratings_count);

  const best = teachers.find((t) => t.ratings_count >= MIN_RATINGS_FOR_BADGE);
  if (best) best.recommended = true;
  return { course_id: String(courseId), course_mean: Number(courseMean.toFixed(2)), teachers };
}
