// new file (F7). "My list" on the old Bookmark model (bookmarks), extended with
// optional kind / chapter_id / note_id / profile_id. Video bookmarks are written exactly like the
// old watch-later rows (sho_type 1 master / 2 episode, is_watch_later 1; un-bookmarking deletes the
// row, as courseService.upsertBookmark does), so they keep showing in the old list.
// Old rows have no profile_id and are shown to every profile of the account.
import Bookmark from "../models/Bookmark.js";
import Chapter from "../models/Chapter.js";
import Episode from "../models/ShoSeriesEpisode.js";
import MasterDetail from "../models/MasterDetail.js";
import { VideoNote } from "../models/Learning.js";
import { httpError } from "../lib/featureHandler.js";

const view = (b) => ({
  id: String(b._id),
  kind: b.kind || "video",
  video_id: b.episode_id ? String(b.episode_id) : b.master_details_id ? String(b.master_details_id) : null,
  chapter_id: b.chapter_id ? String(b.chapter_id) : null,
  note_id: b.note_id ? String(b.note_id) : null,
  title: b.title || null,
  slug: b.slug || null,
  thumbnail_image: b.thumbnail_image || null,
  created_at: b.created_at,
});

const visibleTo = (owner) => ({
  user_id: owner.user_id,
  is_archived: { $ne: true },
  $or: [{ profile_id: owner.profile_id || null }, { profile_id: { $exists: false } }],
});

export async function listBookmarks(owner, { kind, skip = 0, limit = 20 }) {
  const filter = { ...visibleTo(owner) };
  if (kind === "video") filter.kind = { $in: [null, "video"] };
  else if (kind) filter.kind = kind;
  const [items, total] = await Promise.all([
    Bookmark.find(filter).sort({ created_at: -1 }).skip(skip).limit(limit).lean(),
    Bookmark.countDocuments(filter),
  ]);
  return { total, items: items.map(view) };
}

// The identifying query and the fields to store, per kind.
async function target(owner, kind, id) {
  if (kind === "video") {
    const episode = await Episode.findById(id).select("title slug master_details_id episode_index").lean();
    if (episode) {
      return {
        key: { sho_type: 2, episode_id: episode._id },
        fields: { master_details_id: episode.master_details_id, title: episode.title, slug: episode.slug, episode_index: episode.episode_index },
      };
    }
    const master = await MasterDetail.findById(id).select("title slug").lean();
    if (!master) throw httpError("Video not found", 404);
    return { key: { sho_type: 1, master_details_id: master._id }, fields: { title: master.title, slug: master.slug } };
  }
  if (kind === "chapter") {
    const chapter = await Chapter.findById(id).select("title slug").lean();
    if (!chapter) throw httpError("Chapter not found", 404);
    return { key: { kind: "chapter", chapter_id: chapter._id }, fields: { title: chapter.title, slug: chapter.slug } };
  }
  const note = await VideoNote.findOne({ _id: id, userId: owner.user_id, profileId: owner.profile_id || null }).select("content").lean();
  if (!note) throw httpError("Note not found", 404);
  return { key: { kind: "note", note_id: note._id }, fields: { title: String(note.content).slice(0, 80) } };
}

/** POST /api/bookmarks/toggle { kind, id } */
export async function toggleBookmark(owner, { kind, id }) {
  const { key, fields } = await target(owner, kind, id);
  const query = { ...key, ...visibleTo(owner) };
  const removed = await Bookmark.findOneAndDelete(query).lean();
  if (removed) return { bookmarked: false, kind, id: String(id) };
  const doc = await Bookmark.create({
    user_id: owner.user_id,
    profile_id: owner.profile_id || undefined,
    kind,
    ...key,
    ...fields,
    is_watch_later: kind === "video" ? 1 : 0,
    created_at: new Date(),
    updated_at: new Date(),
  });
  return { bookmarked: true, kind, id: String(id), bookmark: view(doc.toObject()) };
}
