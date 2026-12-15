// new file (F15). Chapter notes PDFs.
import { handle } from "../lib/featureHandler.js";
import { archiveChapterNote, createChapterNote, getDownloadUrl, listChapterNotes } from "../services/notesDownloadService.js";

export const listForChapter = handle(async (req) => ({ data: { notes: await listChapterNotes(req.user._id, req.params.chapterId) } }));
export const download = handle(async (req) => ({ data: await getDownloadUrl(req.user._id, req.params.id) }));
export const create = handle(async (req) => ({ message: "Notes added", data: await createChapterNote(req.user._id, req.body) }));
export const archive = handle(async (req) => ({ message: "Notes archived", data: await archiveChapterNote(req.params.id) }));
