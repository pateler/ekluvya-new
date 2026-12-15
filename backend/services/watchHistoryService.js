import { resourceModel } from "../config/resource.js";
import mongoose from "mongoose";
import { checkSubscriptionExists } from "./commonService.js";
import { getChapterPreviewVideoIds } from "./courseService.js";

const CDN_BASE = process.env.CDN_URL;

const getCdnUrl = (path) => {
  if (!path) return null;
  if (path.startsWith("http://") || path.startsWith("https://")) return path;
  return `${CDN_BASE}/${path.replace(/^\//, "")}`;
};

const VIDEO_FIELDS =
  "new_thumbnail_images thumbnail_list title slug studio_name studio_slug " +
  "hls_playlist_url video_url url duration video_duration"; // episodes store their length in video_duration

const toVideoDetails = (video) => {
  const thumbnail =
    video.new_thumbnail_images?.default?.to ||
    video.thumbnail_list?.[0]?.images?.default?.to ||
    null;
  const thumbnail_webp =
    video.new_thumbnail_images?.webp?.to ||
    video.thumbnail_list?.[0]?.images?.webp?.to ||
    null;
  const hls_playlist_url =
    video.hls_playlist_url || video.video_url || video.url || null;
  const duration = video.duration || video.video_duration || 0;

  return {
    title: video.title,
    slug: video.slug,
    studio_name: video.studio_name,
    studio_slug: video.studio_slug,
    thumbnail: thumbnail ? getCdnUrl(thumbnail) : null,
    thumbnail_webp: thumbnail_webp ? getCdnUrl(thumbnail_webp) : null,
    hls_playlist_url,
    duration: parseFloat(duration),
  };
};

const fetchVideoWithThumbnail = async (mediaId) => {
  try {
    const Video = (await import("../models/ShoSeriesEpisode.js")).default;
    const video = await Video.findById(mediaId).select(VIDEO_FIELDS).lean();

    return video ? toVideoDetails(video) : null;
  } catch (error) {
    console.error(`Error fetching video thumbnail for ${mediaId}:`, error);
    return null;
  }
};

// One query for a whole list. Ids that are not valid ObjectIds are left out and so
// count as not found, which is what the single lookup does with them.
const fetchVideosWithThumbnails = async (mediaIds) => {
  const detailsById = new Map();
  try {
    const ids = mediaIds.filter((id) => mongoose.Types.ObjectId.isValid(id));
    if (!ids.length) return detailsById;

    const Video = (await import("../models/ShoSeriesEpisode.js")).default;
    const videos = await Video.find({ _id: { $in: ids } })
      .select(`${VIDEO_FIELDS} monetization master_details_id`)
      .populate({
        path: "master_details_id",
        model: resourceModel["master_detail"],
        select: "monetization chapter",
      })
      .lean();
    for (const video of videos) {
      const master = video.master_details_id;
      detailsById.set(String(video._id), {
        ...toVideoDetails(video),
        // Same rule as /videos/details: the series' monetization, then the episode's, else paid.
        monetization:
          typeof master?.monetization === "number"
            ? master.monetization
            : typeof video.monetization === "number"
              ? video.monetization
              : 8,
        master_id: master?._id ? String(master._id) : null,
        chapter_id: master?.chapter ? String(master.chapter) : null,
      });
    }
  } catch (error) {
    console.error("Error fetching video thumbnails:", error);
  }
  return detailsById;
};

const fetchMasterDetailsTitle = async (mediaId, shoType) => {
  try {
    if (shoType === "2") {
      const episode = await resourceModel["sho_series_episodes"]
        .findById(mediaId)
        .populate({
          path: "master_details_id",
          select: "title slug studio_name studio_slug",
        })
        .select("title slug studio_name studio_slug")
        .lean();

      if (episode) {
        return {
          title: episode.title || episode.master_details_id?.title,
          slug: episode.slug || episode.master_details_id?.slug,
          studio_name:
            episode.master_details_id?.studio_name || episode.studio_name,
          studio_slug:
            episode.master_details_id?.studio_slug || episode.studio_slug,
        };
      }
    }

    if (shoType === "1") {
      const movie = await resourceModel["sho_movies"]
        .findById(mediaId)
        .populate({
          path: "master_details_id",
          select: "title slug studio_name studio_slug",
        })
        .select("title slug studio_name studio_slug")
        .lean();

      if (movie) {
        return {
          title: movie.title || movie.master_details_id?.title,
          slug: movie.slug || movie.master_details_id?.slug,
          studio_name:
            movie.master_details_id?.studio_name || movie.studio_name,
          studio_slug:
            movie.master_details_id?.studio_slug || movie.studio_slug,
        };
      }
    }

    return null;
  } catch (error) {
    console.error(`Error fetching master details for ${mediaId}:`, error);
    return null;
  }
};

// Catalogue details stored on a history row. Progress saves repeat every few seconds
// for the same video, so a found result is remembered briefly; a miss is never cached.
const MEDIA_META_TTL_MS = 10 * 60 * 1000;
const mediaMetaCache = new Map();
const resolveMediaMeta = async (mediaId) => {
  const key = String(mediaId);
  const cached = mediaMetaCache.get(key);
  if (cached && cached.expires > Date.now()) return cached.meta;

  const meta = {
    title: "Untitled Video",
    slug: "",
    studioName: null,
    studioSlug: null,
    thumbnailImage: null,
    duration: 0,
  };
  let found = false;

  const videoDetails = await fetchVideoWithThumbnail(mediaId);
  if (videoDetails) {
    found = true;
    meta.title = videoDetails.title || meta.title;
    meta.slug = videoDetails.slug || "";
    meta.studioName = videoDetails.studio_name;
    meta.studioSlug = videoDetails.studio_slug;
    meta.thumbnailImage =
      videoDetails.thumbnail?.replace(CDN_BASE, "").replace(/^\//, "") || null;
    meta.duration = videoDetails.duration;
  } else {
    const masterDetails = await fetchMasterDetailsTitle(mediaId, "2");
    if (masterDetails) {
      found = true;
      meta.title = masterDetails.title || meta.title;
      meta.slug = masterDetails.slug || "";
      meta.studioName = masterDetails.studio_name;
      meta.studioSlug = masterDetails.studio_slug;
    }
  }

  if (found) {
    if (mediaMetaCache.size > 2000) mediaMetaCache.clear();
    mediaMetaCache.set(key, { meta, expires: Date.now() + MEDIA_META_TTL_MS });
  }
  return meta;
};

class WatchHistoryService {
  async getContinueWatching(userId, profileId, isPromo = true, req = null) {
    try {
      const collection = resourceModel.watch_duration_history_studio;

      if (!collection) {
        console.error("Collection watch_duration_history_studio not found");
        return { data: [], total: 0 };
      }

      const userObjectId = new mongoose.Types.ObjectId(userId);
      const profileObjectId = new mongoose.Types.ObjectId(profileId);

      const rawRecords = await collection
        .find({
          user_id: userObjectId,
          profile_id: profileObjectId,
          // Was { $ne: "", $ne: null }: a duplicate key, so only $ne: null applied.
          watched_duration: { $exists: true, $nin: ["", null] },
          video_duration: { $exists: true, $nin: ["", null] },
        })
        .select(
          "_id media_id profile_id watched_duration video_duration updated_at created_at is_latest_watch sho_type title slug studio_name studio_slug",
        )
        .sort({ updated_at: -1 })
        .lean();

      if (rawRecords.length === 0) {
        return { data: [], total: 0 };
      }

      // Look up the videos first: their real duration decides what is still in progress,
      // since the video_duration copied onto a history row can be stale.
      // History rows can be written for any media_id, so only subscribers get URLs here;
      // everyone else resolves playback through /videos/details, which checks access.
      const mediaIds = [
        ...new Set(
          rawRecords.map((record) => record.media_id?.toString()).filter(Boolean),
        ),
      ];
      const [subscription, videoDetailsById] = await Promise.all([
        checkSubscriptionExists({ _id: userId }),
        fetchVideosWithThumbnails(mediaIds),
      ]);
      const includeUrls = subscription.is_user_subscribed === true;

      // Real duration of the video, falling back to the history row's copy when the
      // video is not found or has no duration.
      const durationOf = (record, videoDetails) =>
        videoDetails?.duration > 0
          ? videoDetails.duration
          : parseFloat(record.video_duration) || 0;

      // Keep the most recent in-progress row per video (rows are sorted newest first),
      // then apply the caller's limit, so the per-row fallback lookups below only run
      // for rows that are returned.
      const eligible = [];
      const seenMediaIds = new Set();
      for (const record of rawRecords) {
        const mediaIdStr = record.media_id?.toString();
        if (seenMediaIds.has(mediaIdStr)) continue;

        const videoDetails = videoDetailsById.get(String(record.media_id)) || null;
        const actualDuration = durationOf(record, videoDetails);
        const watchedDuration = parseFloat(record.watched_duration) || 0;
        if (watchedDuration >= actualDuration) continue;

        seenMediaIds.add(mediaIdStr);
        eligible.push({ record, videoDetails, actualDuration });
      }
      const limitParam = String(req?.query?.limit ?? "");
      const limit = /^\d+$/.test(limitParam) ? Number(limitParam) : 0;
      const returned = limit > 0 ? eligible.slice(0, limit) : eligible;

      // Lock state as /videos/details reports it, so the client needn't call it per row.
      const paidChapterIds = new Set();
      for (const { videoDetails } of returned) {
        if (videoDetails?.monetization === 8 && videoDetails.chapter_id) {
          paidChapterIds.add(videoDetails.chapter_id);
        }
      }
      const previewIdsByChapter = new Map(
        await Promise.all(
          [...paidChapterIds].map(async (id) => [
            id,
            await getChapterPreviewVideoIds(id).catch(() => null),
          ]),
        ),
      );
      const lockFields = (videoDetails, mediaId) => {
        if (!videoDetails) return {};
        const { monetization, chapter_id, master_id } = videoDetails;
        if (monetization !== 8 || !chapter_id) {
          return { monetization, is_free_preview: monetization === 5 };
        }
        const previewIds = previewIdsByChapter.get(chapter_id);
        if (!previewIds) return {}; // lookup failed: the client asks /videos/details
        return {
          monetization,
          is_free_preview:
            previewIds.has(String(mediaId)) || previewIds.has(master_id),
        };
      };

      // Enrich each record
      const enrichedData = await Promise.all(
        returned.map(async ({ record, videoDetails, actualDuration }) => {
          let masterDetails = null;
          if (!videoDetails) {
            masterDetails = await fetchMasterDetailsTitle(
              record.media_id,
              record.sho_type || "2",
            );
          }

          const videoDuration = parseFloat(record.video_duration) || 0;
          const watchedDuration = parseFloat(record.watched_duration) || 0;
          const progress =
            actualDuration > 0 ? (watchedDuration / actualDuration) * 100 : 0;

          const title =
            videoDetails?.title ||
            masterDetails?.title ||
            record.title ||
            "Untitled Video";
          const slug =
            videoDetails?.slug || masterDetails?.slug || record.slug || "";
          const studioName =
            videoDetails?.studio_name ||
            masterDetails?.studio_name ||
            record.studio_name;
          const studioSlug =
            videoDetails?.studio_slug ||
            masterDetails?.studio_slug ||
            record.studio_slug;

          const thumbnail = videoDetails?.thumbnail || null;
          const thumbnailWebp = videoDetails?.thumbnail_webp || null;

          return {
            _id: record._id,
            media_id: record.media_id,
            profile_id: record.profile_id,
            title,
            slug,
            video_duration: actualDuration || "0",
            watched_duration: record.watched_duration || "0",
            progress: Math.min(progress, 99),
            thumbnail,
            thumbnail_webp: thumbnailWebp,
            hls_playlist_url: includeUrls
              ? videoDetails?.hls_playlist_url || null
              : null,
            ...lockFields(videoDetails, record.media_id),
            // Lets the player list the rest of the chapter without another lookup.
            chapter_id: videoDetails?.chapter_id || null,
            studio_name: studioName,
            studio_slug: studioSlug,
            sho_type: record.sho_type || "2",
            is_latest_watch:
              record.is_latest_watch === true || record.is_latest_watch === 1,
            updated_at: record.updated_at,
            created_at: record.created_at,
            season_details: null,
            episode_index: null,
            master_details_id: null,
          };
        }),
      );

      return {
        data: enrichedData,
        total: eligible.length,
      };
    } catch (error) {
      console.error("Error in getContinueWatching:", error);
      throw error;
    }
  }

  async updateWatchProgress(userId, watchData, req = null) {
    try {
      const {
        media_id,
        profile_id,
        watched_duration = 0,
        video_duration = null,
        play_time = 0,
      } = watchData;

      const collection = resourceModel.watch_duration_history_studio;

      if (!collection) {
        console.error("Collection not found");
        return { success: false, message: "Collection not found" };
      }

      const shoType = "2";
      const {
        title,
        slug,
        studioName,
        studioSlug,
        thumbnailImage,
        duration: catalogueDuration,
      } = await resolveMediaMeta(media_id);
      // The catalogue duration wins: the player has been seen reporting the length of
      // the previously played video. Its value is only used when the catalogue has none.
      let finalVideoDuration = 0;
      if (catalogueDuration > 0) {
        finalVideoDuration = catalogueDuration;
      } else if (video_duration && video_duration > 0) {
        finalVideoDuration = video_duration;
      }

      const userObjectId = new mongoose.Types.ObjectId(userId);
      const profileObjectId = new mongoose.Types.ObjectId(profile_id);
      const mediaObjectId = new mongoose.Types.ObjectId(media_id);

      const doc = {
        user_id: userObjectId,
        profile_id: profileObjectId,
        media_id: mediaObjectId,
        sho_type: shoType,
        title,
        slug,
        watched_duration: watched_duration.toString(),
        video_duration: finalVideoDuration.toString(), // ← corrected duration
        thumbnail_image: thumbnailImage,
        studio_name: studioName,
        studio_slug: studioSlug,
        updated_at: new Date(),
        is_latest_watch: true,
      };

      // Same upsert as before, but it also hands back the row as it was.
      const previous = await collection
        .findOneAndUpdate(
          {
            user_id: userObjectId,
            profile_id: profileObjectId,
            media_id: mediaObjectId,
          },
          {
            $set: doc,
            $setOnInsert: { created_at: new Date() },
          },
          { upsert: true, returnDocument: "before" },
        )
        .select("is_latest_watch")
        .lean();

      // The other rows only need clearing when this one was not already the latest.
      if (!previous || previous.is_latest_watch !== true) {
        await collection.updateMany(
          {
            user_id: userObjectId,
            profile_id: profileObjectId,
            media_id: { $ne: mediaObjectId },
            is_latest_watch: true,
          },
          {
            $set: { is_latest_watch: false },
          },
        );
      }

      return {
        success: true,
        media_id,
        watched_duration,
        title,
      };
    } catch (error) {
      console.error("Error in updateWatchProgress:", error);
      throw error;
    }
  }

  async clearWatchHistory(userId, profileId) {
    try {
      const collection = resourceModel.watch_duration_history_studio;
      if (!collection) {
        return { deletedCount: 0, message: "Collection not found" };
      }

      const userObjectId = new mongoose.Types.ObjectId(userId);
      const profileObjectId = new mongoose.Types.ObjectId(profileId);

      const result = await collection.deleteMany({
        user_id: userObjectId,
        profile_id: profileObjectId,
      });

      return {
        deletedCount: result.deletedCount,
        message: "Watch history cleared successfully",
      };
    } catch (error) {
      console.error("Error in clearWatchHistory:", error);
      throw error;
    }
  }

  async deleteSingleWatchHistory(userId, profileId, mediaId) {
    try {
      const collection = resourceModel.watch_duration_history_studio;
      if (!collection) {
        return { deletedCount: 0, message: "Collection not found" };
      }

      const userObjectId = new mongoose.Types.ObjectId(userId);
      const profileObjectId = new mongoose.Types.ObjectId(profileId); // ← was profile_id (undefined)
      const mediaObjectId = new mongoose.Types.ObjectId(mediaId);

      const result = await collection.deleteOne({
        user_id: userObjectId,
        profile_id: profileObjectId,
        media_id: mediaObjectId,
      });

      return {
        deletedCount: result.deletedCount,
        media_id: mediaId,
        message: "Watch history deleted successfully",
      };
    } catch (error) {
      console.error("Error in deleteSingleWatchHistory:", error);
      throw error;
    }
  }
}

export default new WatchHistoryService();
