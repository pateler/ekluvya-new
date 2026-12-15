// new file. My List: GET /api/my-learning/list (MY-LEARNING-API.md §2). Videos = F7 video bookmarks (old watch-later
// rows included); notes = F6 timestamped notes. Writes stay on /api/bookmarks/toggle and /api/notes/:id.
import Bookmark from "../../models/Bookmark.js";
import { VideoNote } from "../../models/Learning.js";
import { escapeRegex } from "../../lib/queryUtils.js";
import { sampleLabelsOn } from "../../config/myLearning.js";
import { bestWatchByVideo } from "./chapterCompletion.js";
import { videoMeta } from "./catalog.js";
import { ownerIds, resumeVideo, watchRows } from "./overviewService.js";

const SCAN = 500; // a list is a personal collection; filters run over at most this many rows

const bookmarkFilter = (owner) => ({
  user_id: owner.user_id,
  is_archived: { $ne: true },
  kind: { $in: [null, "video"] },
  $or: [{ profile_id: owner.profile_id || null }, { profile_id: { $exists: false } }],
});
const noteFilter = (owner) => ({ userId: owner.user_id, profileId: owner.profile_id || null });
const sample = (doc) => (doc?.isSample && sampleLabelsOn() ? { isSample: true } : {});

/** "Laws of exponents\na^m x a^n = ..." -> title + excerpt (plain text; the client escapes it). */
export function splitNote(content) {
  const text = String(content || "").replace(/\r/g, "").trim();
  const [first, ...rest] = text.split("\n");
  const title = first.length > 80 ? `${first.slice(0, 79)}…` : first;
  const body = (first.length > 80 ? text : rest.join(" ")).replace(/\s+/g, " ").trim();
  return { title, excerpt: body.length > 160 ? `${body.slice(0, 159)}…` : body };
}

const matches = (item, { subject, chapter }) => (!subject || item.subjectRef === subject) && (!chapter || item.chapterRef === chapter);
const bySubject = (a, b) => String(a.subjectTitle || "~").localeCompare(String(b.subjectTitle || "~")) || String(a.title).localeCompare(String(b.title));

function filtersOf(items) {
  const subjects = [];
  const chapters = [];
  for (const i of items) {
    if (i.subjectRef && !subjects.some((s) => s.subjectRef === i.subjectRef)) subjects.push({ subjectRef: i.subjectRef, subjectTitle: i.subjectTitle });
    if (i.chapterRef && !chapters.some((c) => c.chapterRef === i.chapterRef)) chapters.push({ chapterRef: i.chapterRef, chapterTitle: i.chapterTitle, subjectRef: i.subjectRef });
  }
  return { subjects, chapters };
}

async function videoItems(owner, q) {
  const filter = bookmarkFilter(owner);
  if (q) filter.title = { $regex: escapeRegex(q.slice(0, 100)), $options: "i" };
  const rows = await Bookmark.find(filter).sort({ created_at: -1 }).limit(SCAN).lean();
  const refs = rows.map((b) => String(b.episode_id || b.master_details_id || "")).filter(Boolean);
  const [meta, watches] = await Promise.all([videoMeta(refs), refs.length ? watchRows(owner, { media_id: { $in: rows.map((b) => b.episode_id || b.master_details_id).filter(Boolean) } }) : []]);
  const best = bestWatchByVideo(watches);
  return rows.flatMap((b) => {
    const ref = String(b.episode_id || b.master_details_id || "");
    const m = meta.get(ref) || (ref ? { contentRef: ref, title: b.title || "", chapterRef: null, chapterTitle: null, chapterNumber: null, subjectRef: null, subjectTitle: null, durationSec: 0, provider: b.studio_name || null, thumbnail: b.thumbnail_image || null } : null);
    if (!m) return [];
    return [{ ...resumeVideo(m, best.get(ref)), bookmarkId: String(b._id), savedAt: b.created_at || null, ...sample(b) }];
  });
}

async function noteItems(owner, q) {
  const filter = noteFilter(owner);
  if (q) filter.content = { $regex: escapeRegex(q.slice(0, 100)), $options: "i" };
  const notes = await VideoNote.find(filter).sort({ updatedAt: -1 }).limit(SCAN).lean();
  const meta = await videoMeta(notes.map((n) => n.lessonId));
  return notes.map((n) => {
    const m = meta.get(String(n.lessonId));
    return {
      noteId: String(n._id),
      contentRef: String(n.lessonId),
      videoTitle: m?.title || null,
      chapterRef: m?.chapterRef || (n.chapterId ? String(n.chapterId) : null),
      chapterTitle: m?.chapterTitle || null,
      subjectRef: m?.subjectRef || null,
      subjectTitle: m?.subjectTitle || null,
      ...splitNote(n.content),
      content: n.content,
      timestampSec: Math.max(0, Math.round(n.timestampSec || 0)),
      createdAt: n.createdAt,
      updatedAt: n.updatedAt,
      ...sample(n),
    };
  });
}

export async function getList(ownerIn, { tab = "videos", q, subject, chapter, sort = "recent", skip = 0, limit = 20 }) {
  const owner = ownerIds(ownerIn);
  const [videos, notes] = await Promise.all([Bookmark.countDocuments(bookmarkFilter(owner)), VideoNote.countDocuments(noteFilter(owner))]);
  const all = tab === "notes" ? await noteItems(owner, q) : await videoItems(owner, q);
  let items = all.filter((i) => matches(i, { subject, chapter }));
  if (sort === "subject") items = [...items].sort(bySubject);
  return { counts: { videos, notes }, tab, items: items.slice(skip, skip + limit), filters: filtersOf(all), total: items.length };
}
