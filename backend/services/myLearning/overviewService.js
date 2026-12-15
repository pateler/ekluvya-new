// new file. My Learning progress: GET /api/my-learning/overview, PUT /goal, GET /chapters (MY-LEARNING-API.md §1).
import mongoose from "mongoose";
import LearnerStat from "../../models/LearnerStat.js";
import LearnerStudyPlan from "../../models/LearnerStudyPlan.js";
import Profile from "../../models/Profile.js";
import TopicMastery from "../../models/TopicMastery.js";
import Watch from "../../models/WatchDurationHistoryStudio.js";
import { VideoNote } from "../../models/Learning.js";
import { addDays, istDay } from "../../lib/istDay.js";
import { CONTINUE_LIMIT, DEFAULT_GOAL_VIDEOS, GOAL_VIDEO_OPTIONS } from "../../config/myLearning.js";
import { bestWatchByVideo, chapterCompletion, clampPercent, groupChapterRows } from "./chapterCompletion.js";
import { catalogDocs, chapterNumber, chapterVideos, siblingChapters, videoMeta } from "./catalog.js";

const MAX_WATCH_ROWS = 5000;

const oid = (v) => (v ? new mongoose.Types.ObjectId(String(v)) : null);
export const ownerIds = (owner) => ({ user_id: oid(owner.user_id), profile_id: owner.profile_id ? oid(owner.profile_id) : null });

/** The profile's watch rows (newest first), as { media_id, watched_duration, video_duration, updated_at }. */
export const watchRows = (owner, filter = {}) =>
  Watch.find({ user_id: owner.user_id, profile_id: owner.profile_id, ...filter })
    .sort({ updated_at: -1 })
    .limit(MAX_WATCH_ROWS)
    .select("media_id watched_duration video_duration updated_at")
    .lean();

export const resumeVideo = (meta, w) => {
  const duration = meta.durationSec || w?.durationSec || 0;
  const position = Math.min(w?.positionSec || 0, duration || Infinity);
  return {
    contentRef: meta.contentRef,
    title: meta.title,
    chapterRef: meta.chapterRef,
    chapterTitle: meta.chapterTitle,
    chapterNumber: meta.chapterNumber,
    subjectRef: meta.subjectRef,
    subjectTitle: meta.subjectTitle,
    durationSec: duration,
    provider: meta.provider,
    thumbnail: meta.thumbnail,
    resumePositionSec: Math.round(Number.isFinite(position) ? position : 0),
    percent: clampPercent(Number.isFinite(position) ? position : 0, duration),
    completed: Boolean(w?.completed),
    lastWatchedAt: w?.lastWatchedAt || null,
  };
};

const goalView = (stat, day = istDay()) => {
  const videosPerDay = GOAL_VIDEO_OPTIONS.includes(stat?.daily_goal_videos) ? stat.daily_goal_videos : DEFAULT_GOAL_VIDEOS;
  const videosToday = stat?.today?.day === day ? stat.today.videos_completed || 0 : 0;
  return { videosPerDay, allowedValues: [...GOAL_VIDEO_OPTIONS], videosToday, percent: clampPercent(Math.min(videosToday, videosPerDay), videosPerDay), met: videosToday >= videosPerDay };
};

const fullName = (p) => [p?.first_name, p?.last_name].filter(Boolean).join(" ").trim();

/** First unfinished video of a chapter, or null. */
async function firstOpenVideo(chapterRef, best) {
  const list = (await chapterVideos([chapterRef])).get(String(chapterRef)) || [];
  return list.find((v) => !best.get(v.ref)?.completed) || null;
}

async function planNext(owner, today, best) {
  const plan = await LearnerStudyPlan.findOne({ ...owner, saved: true, primary: true, status: "active" }).select("schedule").lean();
  const day = plan?.schedule?.find((d) => d.date === today);
  for (const s of day?.sessions || []) {
    const item = s.items.find((i) => i.type === "video" && i.state !== "done" && i.ref && !best.get(String(i.ref))?.completed);
    if (item) return item.ref;
  }
  return null;
}

export async function getOverview(ownerIn, user) {
  const owner = ownerIds(ownerIn);
  const today = istDay();
  const [stat, profiles, rows, notesCount, minutesAgg] = await Promise.all([
    LearnerStat.findOne(owner).lean(),
    Profile.find({ user_id: owner.user_id, is_archived: { $in: [0, false, null] } }).select("first_name last_name").sort({ _id: 1 }).limit(10).lean(),
    watchRows(owner),
    VideoNote.countDocuments({ userId: owner.user_id, profileId: owner.profile_id }),
    Watch.aggregate([
      { $match: { user_id: owner.user_id, profile_id: owner.profile_id } },
      { $group: { _id: null, s: { $sum: { $convert: { input: "$watched_duration", to: "double", onError: 0, onNull: 0 } } } } },
    ]),
  ]);
  const best = bestWatchByVideo(rows);
  const ordered = [...best.entries()].sort((a, b) => (b[1].lastWatchedAt?.getTime() || 0) - (a[1].lastWatchedAt?.getTime() || 0));
  const unfinished = ordered.filter(([, w]) => !w.completed && w.positionSec > 0).slice(0, CONTINUE_LIMIT);
  const recentRef = ordered[0]?.[0];
  const meta = await videoMeta([...unfinished.map(([id]) => id), recentRef].filter(Boolean));
  const continueWatching = unfinished.filter(([id]) => meta.has(id)).map(([id, w]) => resumeVideo(meta.get(id), w));

  // next best: paused > plan > weak topic > next in the most recent chapter
  let nextBest = continueWatching[0] ? { ...continueWatching[0], reason: "paused", reasonTopic: null } : null;
  if (!nextBest) {
    const pick = async (ref, reason, reasonTopic = null) => {
      if (!ref) return null;
      const m = (await videoMeta([ref])).get(String(ref));
      return m ? { ...resumeVideo(m, best.get(String(ref))), reason, reasonTopic } : null;
    };
    nextBest = await pick(await planNext(owner, today, best), "plan");
    if (!nextBest) {
      const weak = await TopicMastery.findOne({ ...owner, chapter_id: { $ne: null }, mastery: { $lt: 0.5 } }).sort({ mastery: 1 }).lean();
      if (weak) nextBest = await pick((await firstOpenVideo(weak.chapter_id, best))?.ref, "weak", weak.topic);
    }
    if (!nextBest && recentRef && meta.get(recentRef)?.chapterRef) {
      nextBest = await pick((await firstOpenVideo(meta.get(recentRef).chapterRef, best))?.ref, "next");
    }
  }

  const active = profiles.find((p) => String(p._id) === String(owner.profile_id));
  const recent = recentRef ? meta.get(recentRef) : null;
  const course = recent?.courseRef ? (await catalogDocs({ courses: [recent.courseRef] })).courses.get(recent.courseRef) : null;
  const alive = stat?.last_active_day === today || stat?.last_active_day === addDays(today, -1);
  const name = fullName(active) || user?.name || fullName(user) || "";
  return {
    student: {
      name,
      firstName: active?.first_name || user?.first_name || String(name).split(" ")[0] || "",
      className: user?.class ? `Class ${String(user.class).replace(/^class\s*/i, "")}` : null,
      trackName: course?.title || null,
      profileId: owner.profile_id ? String(owner.profile_id) : null,
    },
    profiles: profiles.map((p) => ({ id: String(p._id), name: fullName(p) || "Profile", active: String(p._id) === String(owner.profile_id) })),
    goal: goalView(stat, today),
    stats: {
      currentStreak: alive ? stat?.current_streak || 0 : 0,
      longestStreak: stat?.longest_streak || 0,
      watchedMinutes: Math.floor((minutesAgg[0]?.s || 0) / 60),
      notesCount,
    },
    nextBest,
    continueWatching,
    hasActivity: rows.length > 0 || notesCount > 0,
  };
}

export async function setGoal(ownerIn, videosPerDay) {
  const owner = ownerIds(ownerIn);
  const stat = await LearnerStat.findOneAndUpdate(owner, { $set: { ...owner, daily_goal_videos: videosPerDay } }, { upsert: true, returnDocument: "after" }).lean();
  return goalView(stat);
}

/** Completion rows for the profile's chapters (every chapter of the subjects + classes it has watched). */
export async function chapterRows(ownerIn) {
  const owner = ownerIds(ownerIn);
  const rows = await watchRows(owner);
  const watchedIds = [...new Set(rows.map((r) => String(r.media_id)))];
  const meta = await videoMeta(watchedIds);
  const touched = [...new Set([...meta.values()].map((m) => m.chapterRef).filter(Boolean))];
  if (!touched.length) return [];
  const touchedDocs = await catalogDocs({ chapters: touched });
  const subjects = [...new Set([...touchedDocs.chapters.values()].flatMap((c) => (c.subject_ids || []).map(String)))];
  const classes = [...new Set([...touchedDocs.chapters.values()].flatMap((c) => (c.class_ids || []).map(String)))];
  const universe = subjects.length ? await siblingChapters(subjects, classes) : [];
  const all = new Map(universe.map((c) => [String(c._id), c]));
  for (const [k, c] of touchedDocs.chapters) all.set(k, c);
  const videos = await chapterVideos([...all.keys()]);
  const durations = new Map([...videos.values()].flat().map((v) => [v.ref, v.durationSec]));
  const best = bestWatchByVideo(rows, durations);
  const subjectDocs = (await catalogDocs({ subjects })).subjects;
  return [...all.values()].map((c) => {
    const subjectRef = c.subject_ids?.map(String).find((s) => subjectDocs.has(s)) || (c.subject_ids?.[0] ? String(c.subject_ids[0]) : null);
    const subject = subjectRef ? subjectDocs.get(subjectRef) : null;
    const done = chapterCompletion((videos.get(String(c._id)) || []).map((v) => v.ref), best);
    return {
      chapterRef: String(c._id),
      number: chapterNumber(c),
      title: c.title,
      subjectRef,
      subjectTitle: subject?.title || null,
      subjectOrder: subject?.order ?? null,
      ...done,
    };
  });
}

export async function getChapters(ownerIn, { subject, state = "all", sort = "recent", skip = 0, limit = 20 }) {
  const rows = await chapterRows(ownerIn);
  const { list, totals } = groupChapterRows(rows, { subject, state, sort });
  const page = list.slice(skip, skip + limit);
  const groups = [];
  for (const r of page) {
    let g = groups.find((x) => x.subjectRef === r.subjectRef);
    if (!g) groups.push((g = { subjectRef: r.subjectRef, subjectTitle: r.subjectTitle, chapters: [] }));
    const row = { ...r };
    delete row.subjectOrder;
    g.chapters.push(row);
  }
  const subjects = [];
  for (const r of [...rows].sort((a, b) => (a.subjectOrder ?? 0) - (b.subjectOrder ?? 0))) {
    if (r.subjectRef && !subjects.some((s) => s.subjectRef === r.subjectRef)) subjects.push({ subjectRef: r.subjectRef, subjectTitle: r.subjectTitle });
  }
  return { groups, totals, subjects, total: list.length };
}
