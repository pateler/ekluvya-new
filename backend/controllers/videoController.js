// controllers/videoController.js
import Video from "../models/ShoSeriesEpisode.js";
import Provider from "../models/Studio.js";
import mongoose from "mongoose";
import { resourceModel } from "../config/resource.js";
import { checkSubscriptionExists } from "../services/commonService.js";
import { getChapterPreviewVideoIds } from "../services/courseService.js";
import path from "path";
import fs from "fs";

const resolveSeriesMonetization = (video) =>
  typeof video?.master_details_id?.monetization === "number"
    ? video.master_details_id.monetization
    : typeof video?.monetization === "number"
      ? video.monetization
      : 8; // not set anywhere: treated as paid, as the chapter listing does

// Same rule as the chapter listing: the first video of each provider in a chapter.
const isFreePreviewVideo = async (video, monetization) => {
  if (monetization === 5) return true;
  if (monetization !== 8) return false;
  const master = video?.master_details_id;
  const chapterId = master?.chapter?._id || master?.chapter;
  if (!chapterId) return false;
  const previewIds = await getChapterPreviewVideoIds(chapterId);
  // Single videos are listed by master id, series by episode id.
  return (
    previewIds.has(String(video._id)) || previewIds.has(String(master._id))
  );
};

// Sign-in for everything; a live subscription for locked videos past the free preview.
const canPlay = async (user, monetization, isFreePreview) =>
  Boolean(user) &&
  (monetization !== 8 ||
    isFreePreview ||
    (await checkSubscriptionExists(user)).is_user_subscribed === true);

const withoutPlaybackUrls = (data) => ({
  ...data,
  hls_playlist_url: null,
  video_url: null,
  stream_url: null,
  master_details_id: data.master_details_id && {
    ...data.master_details_id,
    hls_playlist_url: null,
    hls_url: null,
  },
});

const VIDEO_DETAILS_TTL_MS = 60 * 1000;
const videoDetailsCache = new Map();

const masterDetailWithChapterPopulate = {
  path: "master_details_id",
  model: resourceModel["master_detail"],
  populate: {
    path: "chapter",
    model: resourceModel["chapters"],
    select: "title slug order",
  },
};

const chapterPopulate = {
  path: "chapter",
  model: resourceModel["chapters"],
  select: "title slug order",
};

export const getVideoProvidersForChapter = async (req, res) => {
  try {
    const { courseId, classId, subjectId, chapterId } = req.query;

    if (!courseId || !classId || !subjectId || !chapterId) {
      return res.status(400).json({
        statusCode: 400,
        message:
          "Missing required query parameters: courseId, classId, subjectId, chapterId",
        error: true,
      });
    }

    if (
      !mongoose.Types.ObjectId.isValid(courseId) ||
      !mongoose.Types.ObjectId.isValid(classId) ||
      !mongoose.Types.ObjectId.isValid(subjectId) ||
      !mongoose.Types.ObjectId.isValid(chapterId)
    ) {
      return res.status(400).json({
        statusCode: 400,
        message: "Invalid ID format",
        error: true,
      });
    }

    const videos = await Video.find({
      course: new mongoose.Types.ObjectId(courseId),
      class: new mongoose.Types.ObjectId(classId),
      subject: new mongoose.Types.ObjectId(subjectId),
      chapter: new mongoose.Types.ObjectId(chapterId),
      is_active: true,
      is_archived: false,
    })
      .populate("provider")
      .sort({ order: 1, created_at: 1 });

    const providerMap = new Map();

    for (const video of videos) {
      const provider = video.provider;
      if (!provider) continue;

      const providerId = provider._id.toString();
      if (!providerMap.has(providerId)) {
        providerMap.set(providerId, {
          _id: provider._id,
          name: provider.name,
          logo: provider.logo,
          instructor: provider.instructor,
          category: provider.category,
          badge: provider.badge,
          videos: [],
        });
      }

      providerMap.get(providerId).videos.push({
        _id: video._id,
        title: video.title,
        duration: video.duration,
        duration_seconds: video.duration_seconds,
        thumbnail: video.thumbnail,
        views: video.views,
        video_url: video.video_url,
        order: video.order,
      });
    }

    const providers = Array.from(providerMap.values());

    res.status(200).json({
      statusCode: 200,
      message: "Video providers fetched successfully",
      status: "success",
      response: { providers },
      error: false,
    });
  } catch (error) {
    console.error("Error in getVideoProvidersForChapter:", error);
    res.status(500).json({
      statusCode: 500,
      message: "Internal server error",
      error: true,
      details:
        process.env.NODE_ENV === "development" ? error.message : undefined,
    });
  }
};

export const getVideoDetails = async (req, res) => {
  try {
    const { mediaId } = req.params;

    if (!mediaId) {
      return res.status(400).json({
        success: false,
        message: "Media ID is required",
        data: null,
      });
    }

    // Validate ObjectId
    if (!mongoose.Types.ObjectId.isValid(mediaId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid Media ID format",
        data: null,
      });
    }

    const sendDetails = async (data) => {
      const playable = await canPlay(
        req.authUser,
        data.monetization,
        data.is_free_preview,
      );
      return res.status(200).json({
        success: true,
        data: playable ? data : withoutPlaybackUrls(data),
      });
    };

    const cached = videoDetailsCache.get(mediaId);
    if (cached && cached.expires > Date.now()) {
      return sendDetails(cached.data);
    }

    let video = null;
    let isMovie = false;

    // Try to find in series episodes
    try {
      video = await resourceModel["sho_series_episodes"]
        .findById(mediaId)
        .populate(masterDetailWithChapterPopulate)
        .lean();
    } catch (err) {
      console.error("Error searching sho_series_episodes:", err.message);
    }

    // If not found, try movies
    if (!video) {
      try {
        video = await resourceModel["sho_movies"]
          .findById(mediaId)
          .populate(masterDetailWithChapterPopulate)
          .lean();

        if (video) {
          isMovie = true;
        }
      } catch (err) {
        console.error("Error searching sho_movies:", err.message);
      }
    }

    if (!video) {
      try {
        const masterDetail = await resourceModel["master_detail"]
          .findById(mediaId)
          .populate(chapterPopulate)
          .lean();

        if (masterDetail) {
          video = {
            ...masterDetail,
            master_details_id: masterDetail,
            hls_playlist_url:
              masterDetail.hls_playlist_url || masterDetail.hls_url || null,
          };
        }
      } catch (err) {
        console.error("Error searching masterdetails:", err.message);
      }
    }

    if (!video) {
      return res.status(404).json({
        success: false,
        message: "Video not found",
        data: null,
      });
    }

    // Safely extract video URLs with fallbacks
    const hlsPlaylistUrl = video.hls_playlist_url || null;
    const videoUrl = video.video_url || video.url || null;

    // Construct stream URL for local serving
    let streamUrl = null;
    if (hlsPlaylistUrl) {
      streamUrl = hlsPlaylistUrl;
    } else if (videoUrl) {
      streamUrl = videoUrl;
    } else {
      // Use the stream endpoint as fallback
      streamUrl = `/api/videos/stream/${mediaId}`;
    }

    // Get thumbnail from various possible locations
    let thumbnailImage = video.thumbnail_image || null;
    let newThumbnailImages = video.new_thumbnail_images || null;
    let thumbnailList = video.thumbnail_list || [];

    // If no thumbnail, try from master_details_id
    if (!thumbnailImage && video.master_details_id) {
      thumbnailImage = video.master_details_id.thumbnail_image || null;
      newThumbnailImages =
        video.master_details_id.new_thumbnail_images || newThumbnailImages;
      thumbnailList = video.master_details_id.thumbnail_list || thumbnailList;
    }

    const monetization = resolveSeriesMonetization(video);
    const responseData = {
      _id: video._id,
      title: video.title || "Untitled Video",
      slug: video.slug || "",
      description:
        video.description || video.master_details_id?.description || "",
      video_duration: video.video_duration || "0",
      monetization,
      is_free_preview: await isFreePreviewVideo(video, monetization),
      is_locked: monetization === 8,
      hls_playlist_url: hlsPlaylistUrl,
      video_url: videoUrl,
      stream_url: streamUrl,
      thumbnail_image: thumbnailImage,
      new_thumbnail_images: newThumbnailImages,
      thumbnail_list: thumbnailList,
      master_details_id: video.master_details_id || null,
      is_movie: isMovie,
    };

    // Bound memory against id enumeration; distinct ids in play are few.
    if (videoDetailsCache.size > 500) videoDetailsCache.clear();
    videoDetailsCache.set(mediaId, {
      data: responseData,
      expires: Date.now() + VIDEO_DETAILS_TTL_MS,
    });

    return sendDetails(responseData);
  } catch (error) {
    console.error("Error in getVideoDetails:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
      data: null,
    });
  }
};

export const getVideoStream = async (req, res) => {
  try {
    const { mediaId } = req.params;

    console.log("getVideoStream called with mediaId:", mediaId);

    if (!mediaId) {
      return res.status(400).json({
        success: false,
        message: "Media ID is required",
      });
    }

    if (!mongoose.Types.ObjectId.isValid(mediaId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid Media ID format",
      });
    }

    let video = null;
    const masterMonetizationPopulate = {
      path: "master_details_id",
      model: resourceModel["master_detail"],
      select: "monetization chapter",
    };

    // Find video in database
    try {
      video = await resourceModel["sho_series_episodes"]
        .findById(mediaId)
        .populate(masterMonetizationPopulate)
        .lean();
    } catch (err) {
      console.log("Error searching sho_series_episodes:", err.message);
    }

    if (!video) {
      try {
        video = await resourceModel["sho_movies"]
          .findById(mediaId)
          .populate(masterMonetizationPopulate)
          .lean();
      } catch (err) {
        console.log("Error searching sho_movies:", err.message);
      }
    }

    if (!video) {
      console.log("Video not found for streaming:", mediaId);
      return res.status(404).json({
        success: false,
        message: "Video not found",
      });
    }

    if (!req.authUser) {
      return res.status(401).json({
        success: false,
        message: "Please sign in to watch this video",
      });
    }
    const monetization = resolveSeriesMonetization(video);
    if (
      !(await canPlay(
        req.authUser,
        monetization,
        await isFreePreviewVideo(video, monetization),
      ))
    ) {
      return res.status(403).json({
        success: false,
        message: "Subscribe to watch this video",
      });
    }

    // Get the HLS URL
    let hlsUrl = video.hls_playlist_url || video.video_url;

    if (!hlsUrl) {
      console.log("No HLS URL found for video:", mediaId);
      return res.status(404).json({
        success: false,
        message: "Video URL not found",
      });
    }

    console.log("Proxying HLS stream from:", hlsUrl);

    // Fetch the manifest file
    const response = await fetch(hlsUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; EkluvyaProxy/1.0)",
      },
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch manifest: ${response.status}`);
    }

    const manifest = await response.text();

    // Get the base URL for segments
    const baseUrl = hlsUrl.substring(0, hlsUrl.lastIndexOf("/") + 1);

    // Rewrite segment URLs in the manifest to go through our proxy
    const proxiedManifest = manifest.replace(
      /(?:https?:\/\/[^/\s]+)?\/?([\w-]+\.ts)/gi,
      `/api/videos/segment/${mediaId}/$1`,
    );

    // Set correct headers for HLS manifest
    res.setHeader("Content-Type", "application/vnd.apple.mpegurl");
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization",
    );
    res.setHeader("Cache-Control", "no-cache");

    res.send(proxiedManifest);
  } catch (error) {
    console.error("Error in getVideoStream:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

export const getVideoSegment = async (req, res) => {
  try {
    const { mediaId, segment } = req.params;

    console.log(`Proxying segment: ${segment} for mediaId: ${mediaId}`);

    // Find the video to get the base URL
    let video = null;

    try {
      video = await resourceModel["sho_series_episodes"]
        .findById(mediaId)
        .lean();
    } catch (err) {
      console.log("Error searching sho_series_episodes:", err.message);
    }

    if (!video) {
      try {
        video = await resourceModel["sho_movies"].findById(mediaId).lean();
      } catch (err) {
        console.log("Error searching sho_movies:", err.message);
      }
    }

    if (!video || !video.hls_playlist_url) {
      return res.status(404).json({ error: "Video not found" });
    }

    // Get the base URL for segments
    const baseUrl = video.hls_playlist_url.substring(
      0,
      video.hls_playlist_url.lastIndexOf("/") + 1,
    );
    const segmentUrl = baseUrl + segment;

    console.log("Fetching segment from:", segmentUrl);

    // Fetch the segment
    const response = await fetch(segmentUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; EkluvyaProxy/1.0)",
      },
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch segment: ${response.status}`);
    }

    const data = await response.arrayBuffer();

    // Set headers for video segment
    res.setHeader("Content-Type", "video/mp2t");
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization",
    );
    res.setHeader("Cache-Control", "public, max-age=3600");

    res.send(Buffer.from(data));
  } catch (error) {
    console.error("Error proxying segment:", error);
    res.status(500).json({ error: "Failed to proxy segment" });
  }
};

export const proxyHlsStream = async (req, res) => {
  try {
    const { mediaId } = req.params;

    // First get the HLS URL from your video record
    let video = await resourceModel["sho_series_episodes"]
      .findById(mediaId)
      .lean();

    if (!video) {
      video = await resourceModel["sho_movies"].findById(mediaId).lean();
    }

    if (!video || !video.hls_playlist_url) {
      return res.status(404).json({ error: "HLS stream not found" });
    }

    const hlsUrl = video.hls_playlist_url;
    console.log("Proxying HLS stream from:", hlsUrl);

    // Fetch the manifest
    const response = await fetch(hlsUrl);
    const data = await response.text();

    // Set correct content type
    res.setHeader("Content-Type", "application/vnd.apple.mpegurl");
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");

    // Replace segment URLs with proxied URLs
    const baseUrl = hlsUrl.substring(0, hlsUrl.lastIndexOf("/") + 1);
    const proxiedData = data.replace(
      /([\w-]+\.ts)/g,
      `/api/videos/proxy-segment/${mediaId}/$1`,
    );

    res.send(proxiedData);
  } catch (error) {
    console.error("Error proxying HLS stream:", error);
    res.status(500).json({ error: "Failed to proxy stream" });
  }
};

// Add function to proxy individual segments
export const proxySegment = async (req, res) => {
  try {
    const { mediaId, segment } = req.params;

    // Get the base HLS URL
    let video = await resourceModel["sho_series_episodes"]
      .findById(mediaId)
      .lean();

    if (!video) {
      video = await resourceModel["sho_movies"].findById(mediaId).lean();
    }

    if (!video || !video.hls_playlist_url) {
      return res.status(404).json({ error: "Segment not found" });
    }

    const baseUrl = video.hls_playlist_url.substring(
      0,
      video.hls_playlist_url.lastIndexOf("/") + 1,
    );
    const segmentUrl = baseUrl + segment;

    console.log("Proxying segment:", segmentUrl);

    const response = await fetch(segmentUrl);
    const data = await response.arrayBuffer();

    res.setHeader("Content-Type", "video/mp2t");
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.send(Buffer.from(data));
  } catch (error) {
    console.error("Error proxying segment:", error);
    res.status(500).json({ error: "Failed to proxy segment" });
  }
};

// added. Guards GET /api/videos/segment/:mediaId/:segment (was unauthenticated).
// Same rule as getVideoStream (sign-in; subscription for locked videos past the free preview). The
// decision is cached per user and video for 5 minutes, so a player fetching hundreds of segments costs
// one check. The segment name must look like the names getVideoStream writes into the manifest, so it
// cannot point the proxy at other paths. VIDEO_SEGMENT_AUTH=false keeps only the name check.
const SEGMENT_NAME = /^[\w-]+\.ts$/i;
const SEGMENT_CACHE_MS = 5 * 60 * 1000;
const segmentDecisions = new Map();

export const authorizeVideoSegment = async (req, res, next) => {
  try {
    const { mediaId, segment } = req.params;
    if (!SEGMENT_NAME.test(String(segment || "")) || !mongoose.Types.ObjectId.isValid(mediaId)) {
      return res.status(400).json({ error: "Invalid segment" });
    }
    if (String(process.env.VIDEO_SEGMENT_AUTH || "true").toLowerCase() === "false") {
      return next();
    }
    if (!req.authUser) {
      return res.status(401).json({ success: false, message: "Please sign in to watch this video" });
    }

    const key = `${req.authUser._id}:${mediaId}`;
    const cached = segmentDecisions.get(key);
    if (cached && cached.expires > Date.now()) {
      return cached.allowed
        ? next()
        : res.status(403).json({ success: false, message: "Subscribe to watch this video" });
    }

    const populate = {
      path: "master_details_id",
      model: resourceModel["master_detail"],
      select: "monetization chapter",
    };
    const video =
      (await resourceModel["sho_series_episodes"].findById(mediaId).populate(populate).lean()) ||
      (await resourceModel["sho_movies"].findById(mediaId).populate(populate).lean());
    if (!video) return res.status(404).json({ error: "Video not found" });

    const monetization = resolveSeriesMonetization(video);
    const allowed = await canPlay(
      req.authUser,
      monetization,
      await isFreePreviewVideo(video, monetization),
    );
    if (segmentDecisions.size > 10000) segmentDecisions.clear();
    segmentDecisions.set(key, { allowed, expires: Date.now() + SEGMENT_CACHE_MS });
    return allowed
      ? next()
      : res.status(403).json({ success: false, message: "Subscribe to watch this video" });
  } catch (error) {
    console.error("Segment access check error:", error.message);
    return res.status(500).json({ error: "Failed to proxy segment" });
  }
};
