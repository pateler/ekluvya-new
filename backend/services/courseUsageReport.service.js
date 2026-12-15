import mongoose from "mongoose";
import MasterDetail from "../models/MasterDetail.js";
import Episode from "../models/ShoSeriesEpisode.js";
import Studio from "../models/Studio.js";
import User from "../models/User.js";
import Watch from "../models/WatchDurationHistoryStudio.js";


const DEFAULT_COURSE = "6821898abb3ce02722ed05b6";
const fail = (message, statusCode = 422) => {
  throw Object.assign(new Error(message), { statusCode });
};
const objectId = (value, name) => {
  if (typeof value !== "string" || !/^[a-f\d]{24}$/i.test(value)) fail(`${name} must be a valid ObjectId`);
  return new mongoose.Types.ObjectId(value);
};

// Catalog durations may be seconds or HH:MM:SS / MM:SS.
export const durationSeconds = (value) => {
  if (value === null || value === undefined || String(value).trim() === "") return null;
  const text = String(value).trim();
  if (!/^\d+(\.\d+)?$/.test(text) && !/^\d+:\d{2}(:\d{2})?$/.test(text)) return null;
  const parts = text.split(":").map(Number);
  if (parts.length > 1 && parts.slice(1).some((part) => part >= 60)) return null;
  const seconds = parts.reduce((total, part) => total * 60 + part, 0);
  return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
};
export const formatSeconds = (value) => {
  const seconds = Math.round(value);
  return `${Math.floor(seconds / 3600)}h ${Math.floor(seconds % 3600 / 60)}m ${seconds % 60}s`;
};
const positiveInt = (value, fallback, name) => {
  if (value === undefined) return fallback;
  if (!/^\d+$/.test(String(value)) || !Number.isSafeInteger(Number(value)) || Number(value) < 1) fail(`${name} must be a positive integer`);
  return Number(value);
};

export async function getCourseUsageReport(query = {}, exportAll = false) {
  if (query.from || query.to) fail("Historical date filtering is unavailable: watch records store latest playback positions, not viewing events.");
  const courseId = objectId(query.courseId || DEFAULT_COURSE, "courseId");
  const page = positiveInt(query.page, 1, "page");
  const limit = Math.min(positiveInt(query.limit, 20, "limit"), 100);
  // Resolve the provider by identity, never by video-title text.
  const providers = await Studio.find({ $or: [{ name: /^\s*ekluvya\s*$/i }, { slug: /^ekluvya$/i }] }).select("_id name").lean();
  if (!providers.length) fail("Ekluvya provider not found", 404);
  const providerIds = providers.map((provider) => provider._id);
  const match = { course: courseId, channels: { $in: providerIds }, is_active: 1, is_archived: 0, is_published: 1 };
  if (query.classId) match.classes = objectId(query.classId, "classId");
  const masters = await MasterDetail.collection.find(match, { projection: { _id: 1, sho_type: 1, video_duration: 1 } }).toArray();
  const seriesIds = masters.filter((row) => row.sho_type === 2).map((row) => row._id);
  const episodes = seriesIds.length ? await Episode.find({ master_details_id: { $in: seriesIds }, is_active: true, is_archived: false, is_published: true }).select("_id video_duration").lean() : [];
  const videos = [...masters.filter((row) => row.sho_type !== 2), ...episodes];
  const lengths = new Map(videos.map((video) => [String(video._id), durationSeconds(video.video_duration)]));
  const records = videos.length ? await Watch.aggregate([
    { $match: { media_id: { $in: videos.map((video) => video._id) }, user_id: { $type: "objectId" } } },
    { $set: { seconds: { $convert: { input: "$watched_duration", to: "double", onError: 0, onNull: 0 } } } },
    { $match: { seconds: { $gt: 0, $lt: Number.MAX_VALUE } } },
    { $group: { _id: { user: "$user_id", media: "$media_id" }, seconds: { $sum: "$seconds" }, first: { $min: "$created_at" }, last: { $max: "$updated_at" } } },
    { $sort: { "_id.user": 1, "_id.media": 1 } },
  ]).allowDiskUse(true) : [];
  const grouped = new Map();
  const watchedVideos = new Set();
  for (const record of records) {
    const id = String(record._id.user);
    const media = String(record._id.media);
    watchedVideos.add(media);
    if (!grouped.has(id)) grouped.set(id, { userId: id, distinctVideosWatched: 0, watchedVideosLengthSeconds: 0, missingVideoDurations: 0, recordedWatchedTimeSeconds: 0, firstRecordedWatch: null, latestRecordedActivity: null });
    const row = grouped.get(id);
    row.distinctVideosWatched++;
    row.watchedVideosLengthSeconds += lengths.get(media) || 0;
    if (lengths.get(media) === null) row.missingVideoDurations++;
    row.recordedWatchedTimeSeconds += record.seconds;
    if (record.first && (!row.firstRecordedWatch || record.first < row.firstRecordedWatch)) row.firstRecordedWatch = record.first;
    if (record.last && (!row.latestRecordedActivity || record.last > row.latestRecordedActivity)) row.latestRecordedActivity = record.last;
  }
  const rows = [...grouped.values()];
  const totalTime = rows.reduce((sum, row) => sum + row.recordedWatchedTimeSeconds, 0);
  const totalLength = [...lengths.values()].reduce((sum, seconds) => sum + (seconds || 0), 0);
  const selected = exportAll ? rows : rows.slice((page - 1) * limit, page * limit);
  const users = selected.length ? await User.find({ _id: { $in: selected.map((row) => row.userId) } }).select("first_name last_name email phone mobile user_type school_code school_name school_address class class_name grade standard section section_name division").lean() : [];
  const userMap = new Map(users.map((user) => [String(user._id), user]));
  const course = await mongoose.connection.collection("courses").findOne({ _id: courseId }, { projection: { title: 1 } });
  if (!course) fail("Course not found", 404);
  return {
    summary: {
      courseId: String(courseId), courseName: course.title,
      providerId: providers.length === 1 ? String(providerIds[0]) : null,
      providerIds: providerIds.map(String).sort(), providerName: "Ekluvya",
      classId: query.classId || null, catalogScope: "Currently active, published, non-archived videos",
      totalVideos: videos.length, totalVideoLengthSeconds: totalLength, totalVideoLength: formatSeconds(totalLength),
      videosWithViewers: watchedVideos.size, videosWithZeroViewers: videos.length - watchedVideos.size,
      uniqueUsers: rows.length, recordedWatchedTimeSeconds: totalTime, recordedWatchedTime: formatSeconds(totalTime),
      averageRecordedWatchedTimePerUserSeconds: rows.length ? totalTime / rows.length : 0,
      averageRecordedWatchedTimePerUser: formatSeconds(rows.length ? totalTime / rows.length : 0),
      missingVideoDurations: [...lengths.values()].filter((value) => value === null).length,
      timeMeaning: "Sum of saved playback positions across user/profile/video records; not lifetime viewing time or replay time.",
    },
    users: selected.map((row) => {
      const user = userMap.get(row.userId) || {};
      return { ...row, userDetailsAvailable: userMap.has(row.userId), name: [user.first_name, user.last_name].filter(Boolean).join(" "), email: user.email || "", phone: user.phone || user.mobile || "", userType: user.user_type || "", schoolCode: user.school_code || "", schoolName: user.school_name || "", schoolAddress: user.school_address || "", class: user.class || user.class_name || user.grade || user.standard || "", section: user.section || user.section_name || user.division || "", watchedVideosLength: formatSeconds(row.watchedVideosLengthSeconds), recordedWatchedTime: formatSeconds(row.recordedWatchedTimeSeconds) };
    }),
    pagination: { total: rows.length, page: exportAll ? 1 : page, limit: exportAll ? rows.length : limit, totalPages: exportAll ? (rows.length ? 1 : 0) : Math.ceil(rows.length / limit) },
  };
}

export function reportCsv(rows, columns) {
  const escape = (value) => {
    let text = value instanceof Date ? value.toISOString() : String(value ?? "");
    if (/^[=+\-@\t\r\n]/.test(text)) text = "'" + text;
    return `"${text.replace(/"/g, '""')}"`;
  };
  return "\uFEFF" + [columns.map(escape).join(","), ...rows.map((row) => columns.map((key) => escape(row[key])).join(","))].join("\r\n");
}

export const USER_COLUMNS = ["userId", "name", "email", "phone", "userType", "schoolCode", "schoolName", "schoolAddress", "class", "section", "distinctVideosWatched", "watchedVideosLengthSeconds", "watchedVideosLength", "recordedWatchedTimeSeconds", "recordedWatchedTime", "firstRecordedWatch", "latestRecordedActivity", "missingVideoDurations", "userDetailsAvailable"];

