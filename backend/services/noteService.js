// new file (F6). Timestamped video notes for old-site videos on the mirrored
// VideoNote model (videonotes): lessonId = video id, chapterId = its chapter, contentType "episode",
// profileId = the owner profile. Every query is scoped to user + profile.
import { VideoNote } from "../models/Learning.js";
import { httpError } from "../lib/featureHandler.js";
import { resolveVideo } from "./progressService.js";

const scope = (owner) => ({ userId: owner.user_id, profileId: owner.profile_id || null });
const view = (n) => ({
  id: String(n._id),
  video_id: String(n.lessonId),
  chapter_id: n.chapterId ? String(n.chapterId) : null,
  timestamp_sec: n.timestampSec,
  content: n.content,
  created_at: n.createdAt,
  updated_at: n.updatedAt,
});

export async function listNotes(owner, { videoId, chapterId, skip = 0, limit = 20 }) {
  const filter = { ...scope(owner), ...(videoId ? { lessonId: videoId } : {}), ...(chapterId ? { chapterId } : {}) };
  const sort = videoId ? { timestampSec: 1 } : { createdAt: -1 };
  const [items, total] = await Promise.all([
    VideoNote.find(filter).sort(sort).skip(skip).limit(limit).lean(),
    VideoNote.countDocuments(filter),
  ]);
  return { total, items: items.map(view) };
}

export async function createNote(owner, { video_id, timestamp_sec, content }) {
  const video = await resolveVideo(video_id);
  if (!video) throw httpError("Video not found", 404);
  if (!video.chapterId) throw httpError("This video is not linked to a chapter yet");
  const note = await VideoNote.create({
    ...scope(owner),
    lessonId: video.videoId,
    chapterId: video.chapterId,
    contentType: "episode",
    timestampSec: Math.round(timestamp_sec),
    content,
  });
  return view(note.toObject());
}

export async function updateNote(owner, id, { content, timestamp_sec }) {
  const $set = {};
  if (content !== undefined) $set.content = content;
  if (timestamp_sec !== undefined) $set.timestampSec = Math.round(timestamp_sec);
  const note = await VideoNote.findOneAndUpdate({ _id: id, ...scope(owner) }, { $set }, { new: true }).lean();
  if (!note) throw httpError("Note not found", 404);
  return view(note);
}

export async function deleteNote(owner, id) {
  const result = await VideoNote.deleteOne({ _id: id, ...scope(owner) });
  if (!result.deletedCount) throw httpError("Note not found", 404);
  return { id: String(id), deleted: true };
}
