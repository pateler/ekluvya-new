// new file. Read-only helpers over the OLD catalogue for My Learning and the planner. Same visibility rules as the
// old course listing (courseService.getHomeData): series masters active + published, their episodes active +
// published; a chapter without series counts its published single videos (sho_type 1).
import mongoose from "mongoose";
import Chapter from "../../models/Chapter.js";
import Class from "../../models/Class.js";
import Course from "../../models/Course.js";
import Subject from "../../models/Subject.js";
import Studio from "../../models/Studio.js";
import StreamCollection from "../../models/StreamCollection.js";
import MasterDetail from "../../models/MasterDetail.js";
import Episode from "../../models/ShoSeriesEpisode.js";
import { durationSeconds } from "../courseUsageReport.service.js";

const SERIES = { sho_type: 2, is_active: 1, is_archived: 0, is_published: 1 };
const SINGLE = { sho_type: 1, is_active: 1, is_archived: 0, is_published: 1 };
const EPISODE = { is_active: true, is_archived: false, is_published: true };
const LIVE_ROW = { is_active: true, is_archived: false };

const ids = (list) => [...new Set((list || []).filter((v) => v && mongoose.isValidObjectId(String(v))).map(String))];
const oids = (list) => ids(list).map((v) => new mongoose.Types.ObjectId(v));
export const chapterNumber = (c) => (Number.isFinite(c?.chapter_order) ? c.chapter_order : Number.isFinite(c?.order) && c.order > 0 ? c.order : null);

const cache = new Map();
const TTL = 10 * 60 * 1000;
const cached = (key) => {
  const hit = cache.get(key);
  return hit && hit.expires > Date.now() ? hit.value : undefined;
};
const remember = (key, value) => {
  if (cache.size > 5000) cache.clear();
  cache.set(key, { value, expires: Date.now() + TTL });
  return value;
};
/** Tests and dev:local reseeds call this. */
export const clearCatalogCache = () => cache.clear();

/**
 * Videos currently in each chapter, in listing order.
 * @returns Map(chapterId -> [{ ref, title, durationSec, masterId, providerId }])
 */
export async function chapterVideos(chapterIds) {
  const want = ids(chapterIds);
  const out = new Map();
  const missing = [];
  for (const c of want) {
    const hit = cached(`cv:${c}`);
    if (hit) out.set(c, hit);
    else missing.push(c);
  }
  if (!missing.length) return out;
  const masters = await MasterDetail.find({ chapter: { $in: oids(missing) }, $or: [SERIES, SINGLE] })
    .select("_id chapter sho_type title video_duration order studio_id provider channels created_at")
    .sort({ order: 1, created_at: 1 })
    .lean();
  const seriesIds = masters.filter((m) => m.sho_type === 2).map((m) => m._id);
  const episodes = seriesIds.length
    ? await Episode.find({ master_details_id: { $in: seriesIds }, ...EPISODE })
        .select("_id master_details_id title video_duration episode_index order studio_id")
        .sort({ episode_index: 1, order: 1, _id: 1 })
        .lean()
    : [];
  const byMaster = new Map();
  for (const e of episodes) {
    const k = String(e.master_details_id);
    if (!byMaster.has(k)) byMaster.set(k, []);
    byMaster.get(k).push(e);
  }
  for (const c of missing) {
    const mine = masters.filter((m) => String(m.chapter) === c);
    const eps = mine
      .filter((m) => m.sho_type === 2)
      .flatMap((m) =>
        (byMaster.get(String(m._id)) || []).map((e) => ({
          ref: String(e._id),
          title: e.title,
          durationSec: durationSeconds(e.video_duration) || 0,
          masterId: String(m._id),
          providerId: String(e.studio_id || m.provider || m.channels || m.studio_id || "") || null,
        })),
      );
    const list = eps.length
      ? eps
      : mine
          .filter((m) => m.sho_type === 1)
          .map((m) => ({
            ref: String(m._id),
            title: m.title,
            durationSec: durationSeconds(m.video_duration) || 0,
            masterId: String(m._id),
            providerId: String(m.provider || m.channels || m.studio_id || "") || null,
          }));
    out.set(c, remember(`cv:${c}`, list));
  }
  return out;
}

/** Chapter, subject, class and course documents by id (titles + order). */
export async function catalogDocs({ chapters = [], subjects = [], classes = [], courses = [] }) {
  const [ch, su, cl, co] = await Promise.all([
    chapters.length ? Chapter.find({ _id: { $in: oids(chapters) } }).select("title slug order chapter_order subject_ids class_ids course_ids").lean() : [],
    subjects.length ? Subject.find({ _id: { $in: oids(subjects) } }).select("title slug order").lean() : [],
    classes.length ? Class.find({ _id: { $in: oids(classes) } }).select("title slug order").lean() : [],
    courses.length ? Course.find({ _id: { $in: oids(courses) } }).select("title slug order streamcollection_ids").lean() : [],
  ]);
  const map = (list) => new Map(list.map((d) => [String(d._id), d]));
  return { chapters: map(ch), subjects: map(su), classes: map(cl), courses: map(co) };
}

/**
 * VideoRef for old-catalogue video ids (episodes or single-video masters). Unknown ids are left out.
 * @returns Map(contentRef -> { contentRef, title, chapterRef, chapterTitle, chapterNumber, subjectRef, subjectTitle,
 *                              subjectOrder, classRef, courseRef, durationSec, provider, thumbnail })
 */
export async function videoMeta(videoIds) {
  const want = ids(videoIds);
  if (!want.length) return new Map();
  const episodes = await Episode.find({ _id: { $in: oids(want) } })
    .select("_id master_details_id title video_duration thumbnail_image studio_id")
    .lean();
  const masterIds = ids([...episodes.map((e) => e.master_details_id), ...want.filter((v) => !episodes.some((e) => String(e._id) === v))]);
  const masters = masterIds.length
    ? await MasterDetail.find({ _id: { $in: oids(masterIds) } })
        .select("_id title video_duration thumbnail_image chapter subject classes course studio_name studio_id provider channels")
        .lean()
    : [];
  const masterById = new Map(masters.map((m) => [String(m._id), m]));
  const docs = await catalogDocs({
    chapters: masters.map((m) => m.chapter),
    subjects: masters.map((m) => m.subject),
  });
  const studioIds = ids([...episodes.map((e) => e.studio_id), ...masters.flatMap((m) => [m.provider, m.channels, m.studio_id])]);
  const studios = studioIds.length ? await Studio.find({ _id: { $in: oids(studioIds) } }).select("name").lean() : [];
  const studioName = new Map(studios.map((s) => [String(s._id), s.name]));
  const out = new Map();
  const build = (ref, title, duration, thumb, studioId, m) => {
    const chapter = m?.chapter ? docs.chapters.get(String(m.chapter)) : null;
    const subjectId = m?.subject || chapter?.subject_ids?.[0] || null;
    const subject = subjectId ? docs.subjects.get(String(subjectId)) : null;
    return {
      contentRef: ref,
      title: title || m?.title || "",
      chapterRef: m?.chapter ? String(m.chapter) : null,
      chapterTitle: chapter?.title || null,
      chapterNumber: chapterNumber(chapter),
      subjectRef: subjectId ? String(subjectId) : null,
      subjectTitle: subject?.title || null,
      subjectOrder: subject?.order ?? null,
      classRef: m?.classes ? String(m.classes) : chapter?.class_ids?.[0] ? String(chapter.class_ids[0]) : null,
      courseRef: m?.course ? String(m.course) : null,
      durationSec: durationSeconds(duration) || durationSeconds(m?.video_duration) || 0,
      provider: studioName.get(String(studioId || "")) || studioName.get(String(m?.provider || m?.channels || m?.studio_id || "")) || m?.studio_name || null,
      thumbnail: thumb || m?.thumbnail_image || null,
    };
  };
  for (const e of episodes) {
    out.set(String(e._id), build(String(e._id), e.title, e.video_duration, e.thumbnail_image, e.studio_id, masterById.get(String(e.master_details_id))));
  }
  for (const v of want) {
    if (out.has(v)) continue;
    const m = masterById.get(v);
    if (m) out.set(v, build(v, m.title, m.video_duration, m.thumbnail_image, null, m));
  }
  return out;
}

/** The level of a course: "college" when its stream collection says so, else "school". */
export async function courseLevels(courseDocs) {
  const scIds = ids(courseDocs.flatMap((c) => c.streamcollection_ids || []));
  const scs = scIds.length ? await StreamCollection.find({ _id: { $in: oids(scIds) } }).select("title").lean() : [];
  const college = new Set(scs.filter((s) => /college|degree|graduat/i.test(s.title || "")).map((s) => String(s._id)));
  return new Map(courseDocs.map((c) => [String(c._id), (c.streamcollection_ids || []).some((s) => college.has(String(s))) ? "college" : "school"]));
}

/** Active courses / classes / subjects / chapters for the planner options (old catalogue, active rows only). */
export const activeCourses = () => Course.find(LIVE_ROW).select("title slug order streamcollection_ids").sort({ order: 1, title: 1 }).lean();
export const activeClasses = (courseRef) => Class.find({ ...LIVE_ROW, course_ids: courseRef }).select("title slug order").sort({ order: 1 }).lean();
export const activeSubjects = (courseRef, classRef) =>
  Subject.find({ ...LIVE_ROW, course_ids: courseRef, class_ids: classRef }).select("title slug order").sort({ order: 1, title: 1 }).lean();
/** Chapters sharing a subject and class with the given chapters (the "my chapters" universe). */
export const siblingChapters = (subjectRefs, classRefs) =>
  Chapter.find({ ...LIVE_ROW, subject_ids: { $in: oids(subjectRefs) }, ...(classRefs.length ? { class_ids: { $in: oids(classRefs) } } : {}) })
    .select("title slug order chapter_order subject_ids class_ids")
    .limit(400)
    .lean();

/** Chapters of a course's class(es), any subject (planner options: disabled classes, chapter counts). */
export const classChapters = (courseRef, classRefs) =>
  Chapter.find({ ...LIVE_ROW, course_ids: courseRef, class_ids: { $in: oids(classRefs) } })
    .select("title slug order chapter_order subject_ids class_ids")
    .limit(3000)
    .lean();

/** Number of active classes per course id. */
export async function classCounts(courseRefs) {
  const rows = await Class.find({ ...LIVE_ROW, course_ids: { $in: oids(courseRefs) } }).select("course_ids").lean();
  const out = new Map();
  for (const r of rows) for (const c of r.course_ids || []) out.set(String(c), (out.get(String(c)) || 0) + 1);
  return out;
}
