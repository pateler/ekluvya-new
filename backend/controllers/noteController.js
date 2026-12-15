// new file (F6). Timestamped notes.
import { handle } from "../lib/featureHandler.js";
import { pageMeta, pageParams } from "../lib/queryUtils.js";
import { ownerFilter } from "../middleware/anyAuth.js";
import { createNote, deleteNote, listNotes, updateNote } from "../services/noteService.js";

export const list = handle(async (req) => {
  const paging = pageParams(req.query);
  const { items, total } = await listNotes(ownerFilter(req), { videoId: req.query.video_id, chapterId: req.query.chapter_id, ...paging });
  return { data: { items, pagination: pageMeta(paging, total) } };
});
export const create = handle(async (req) => ({ message: "Note saved", data: await createNote(ownerFilter(req), req.body) }));
export const update = handle(async (req) => ({ message: "Note updated", data: await updateNote(ownerFilter(req), req.params.id, req.body) }));
export const remove = handle(async (req) => ({ message: "Note deleted", data: await deleteNote(ownerFilter(req), req.params.id) }));
