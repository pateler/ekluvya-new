// What a teacher may see. The ASSIGNMENT is the old school-admin model: active `student_links`
// rows with link_type "teacher" (school_code, class, section, optional subject). Nothing outside
// those rows is readable.
// Content scope (assumption, there is no teacher-chapter table): a teacher authors for chapters whose
// catalogue class carries the same number as an assigned class ("8" matches "Class 8"), limited to the
// assigned subjects when every assignment names one, plus chapters their students have started.
import mongoose from "mongoose";
import StudentLink from "../models/StudentLink.js";
import User from "../models/User.js";
import ChapterProgress from "../models/ChapterProgress.js";
import MasterDetail from "../models/MasterDetail.js";
import Episode from "../models/ShoSeriesEpisode.js";
import { ROLE, roleFilter } from "../lib/roles.js";
import { durationSeconds } from "./courseUsageReport.service.js";

export const httpError = (message, statusCode = 422) => Object.assign(new Error(message), { statusCode });

const collection = (name) => mongoose.connection.collection(name);
const text = (value) => String(value ?? "").trim();
const lower = (value) => text(value).toLowerCase();
export const titleOf = (value) => (typeof value === "string" ? value : value?.en || Object.values(value || {})[0] || "");
export const shortName = (user) => {
  const first = text(user?.first_name) || text(user?.name).split(" ")[0] || "Student";
  const last = text(user?.last_name) || text(user?.name).split(" ").slice(1).join(" ");
  return last ? `${first} ${last[0].toUpperCase()}` : first;
};

export const classKey = (c) => [c.school_code, c.class, c.section].map((v) => encodeURIComponent(text(v))).join("~");

/** The teacher's classes: [{ key, school_code, class, section, subjects|null, studentIds }]. */
let resolver = null;
/** Lets services/teacherAssignmentService.js widen the rule (TEACHER_ASSIGNMENT_MODE). Unset = the old rule only. */
export const setClassResolver = (fn) => { resolver = fn; };
export const teacherClasses = (teacherId) => (resolver ? resolver(teacherId) : membershipClasses(teacherId));

export async function membershipClasses(teacherId) {
  const links = await StudentLink.find({ linked_user_id: teacherId, link_type: ROLE.TEACHER, status: "active" })
    .select("student_id school_code class section subject")
    .lean();
  if (!links.length) return [];
  const students = await User.find({
    $and: [{ _id: { $in: links.map((l) => l.student_id) } }, roleFilter(ROLE.STUDENT), { is_archived: { $nin: [1, true] } }],
  })
    .select("school_code class section")
    .lean();
  const byId = new Map(students.map((s) => [String(s._id), s]));
  const classes = new Map();
  for (const link of links) {
    const student = byId.get(String(link.student_id));
    if (!student) continue;
    const row = {
      school_code: text(link.school_code || student.school_code),
      class: text(link.class || student.class),
      section: text(link.section || student.section),
    };
    const key = classKey(row);
    const entry = classes.get(key) ?? { key, ...row, subjects: [], open: false, ids: new Set() };
    entry.ids.add(String(student._id));
    if (link.subject) entry.subjects.push(text(link.subject));
    else entry.open = true;
    classes.set(key, entry);
  }
  return [...classes.values()]
    .map(({ ids, open, subjects, ...c }) => ({
      ...c,
      subjects: open || !subjects.length ? null : [...new Set(subjects)],
      studentIds: [...ids].map((id) => new mongoose.Types.ObjectId(id)),
    }))
    .sort((a, b) => a.school_code.localeCompare(b.school_code) || a.class.localeCompare(b.class, "en", { numeric: true }) || a.section.localeCompare(b.section));
}

/** The class with this key, else the first one. A key that is not the teacher's is a 404. */
export async function findClass(teacherId, key) {
  const classes = await teacherClasses(teacherId);
  if (!key) return { classes, selected: classes[0] ?? null };
  const selected = classes.find((c) => c.key === key);
  if (!selected) throw httpError("Class not found", 404);
  return { classes, selected };
}

export async function myStudentIdSet(teacherId) {
  return new Set((await teacherClasses(teacherId)).flatMap((c) => c.studentIds.map(String)));
}

/** Chapters in scope for the given classes: Map id -> { id, title, subject, class }. */
export async function scopeChapters(classes) {
  const result = new Map();
  if (!classes.length) return result;
  const classDocs = await collection("classes").find({}, { projection: { title: 1, slug: 1 } }).toArray();
  const wanted = new Map(); // classes._id -> assigned class
  for (const c of classes) {
    const number = c.class.match(/\d+/)?.[0];
    for (const doc of classDocs) {
      const label = `${titleOf(doc.title)} ${doc.slug ?? ""}`;
      const same = lower(titleOf(doc.title)) === lower(c.class) || (number && new RegExp(`(^|\\D)${number}(\\D|$)`).test(label));
      if (same) wanted.set(String(doc._id), c);
    }
  }
  const projection = { title: 1, subject_ids: 1, class_ids: 1 };
  const studied = await ChapterProgress.distinct("chapter_id", { user_id: { $in: classes.flatMap((c) => c.studentIds) } });
  const rows = await collection("chapters")
    .find(
      {
        $or: [
          { class_ids: { $in: [...wanted.keys()].map((id) => new mongoose.Types.ObjectId(id)) }, is_archived: { $ne: true } },
          { _id: { $in: studied } },
        ],
      },
      { projection },
    )
    .limit(2000)
    .toArray();
  const subjectIds = rows.map((r) => r.subject_ids?.[0]).filter(Boolean);
  const subjects = subjectIds.length ? await collection("subjects").find({ _id: { $in: subjectIds } }, { projection: { title: 1 } }).toArray() : [];
  const subjectName = new Map(subjects.map((s) => [String(s._id), titleOf(s.title)]));
  const allowed = classes.every((c) => c.subjects) ? new Set(classes.flatMap((c) => c.subjects).map(lower)) : null;
  for (const row of rows) {
    const subject = subjectName.get(String(row.subject_ids?.[0])) ?? "";
    if (allowed && subject && !allowed.has(lower(subject))) continue;
    const own = (row.class_ids || []).map((id) => wanted.get(String(id))).find(Boolean);
    result.set(String(row._id), { id: String(row._id), title: titleOf(row.title) || "Chapter", subject, class: own?.class ?? classes[0].class });
  }
  return result;
}

/** Videos of those chapters: Map videoId -> { id, title, duration_sec, chapter_id, content_type }. */
export async function scopeVideos(chapters) {
  const videos = new Map();
  const chapterIds = [...chapters.keys()].map((id) => new mongoose.Types.ObjectId(id));
  if (!chapterIds.length) return videos;
  const masters = await MasterDetail.collection
    .find({ chapter: { $in: chapterIds } }, { projection: { chapter: 1, title: 1, video_duration: 1, sho_type: 1 } })
    .limit(2000)
    .toArray();
  const chapterOf = new Map(masters.map((m) => [String(m._id), String(m.chapter)]));
  const episodes = masters.length
    ? await Episode.find({ master_details_id: { $in: masters.map((m) => m._id) }, is_archived: { $ne: true } })
        .select("title video_duration master_details_id episode_index")
        .sort({ episode_index: 1 })
        .limit(5000)
        .lean()
    : [];
  const seen = new Set();
  const add = (doc, chapterId, contentType) =>
    videos.set(String(doc._id), {
      id: String(doc._id),
      title: titleOf(doc.title) || "Video",
      duration_sec: durationSeconds(doc.video_duration) || null,
      chapter_id: chapterId,
      content_type: contentType,
    });
  for (const e of episodes) {
    seen.add(String(e.master_details_id));
    add(e, chapterOf.get(String(e.master_details_id)), "episode");
  }
  for (const m of masters) if (!seen.has(String(m._id)) && m.sho_type !== 2) add(m, String(m.chapter), "lesson");
  return videos;
}

export async function assertOwnChapter(teacherId, chapterId) {
  const chapters = await scopeChapters(await teacherClasses(teacherId));
  if (!chapters.has(String(chapterId))) throw httpError("This chapter is not in your classes", 403);
  return chapters.get(String(chapterId));
}

export async function teacherContent(teacherId) {
  const classes = await teacherClasses(teacherId);
  const chapters = await scopeChapters(classes);
  const videos = await scopeVideos(chapters);
  return { classes, chapters, videos };
}
