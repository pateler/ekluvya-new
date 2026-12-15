// new file (F15). Downloadable chapter notes (PDF) served through short-lived
// CloudFront signed URLs (canned policy, RSA-SHA1, as routes/cloudfrontRoutes.js signs cookies).
// The private key is read at runtime from CLOUDFRONT_PRIVATE_KEY_PATH (default: the same
// lib/private_key.pem the cookie route uses); it is never logged or returned.
// Free notes: any signed-in learner. Others: active entitlement (services/entitlementService.js).
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import ChapterNote from "../models/ChapterNote.js";
import { httpError } from "../lib/featureHandler.js";
import { getEntitlement } from "./entitlementService.js";
import { putPrivateObject, readPrivateObject, storageMode } from "../lib/objectStorage.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const keyPath = () => process.env.CLOUDFRONT_PRIVATE_KEY_PATH || path.join(__dirname, "../lib/private_key.pem");
const cdnBase = () => (process.env.NOTES_CDN_BASE || "https://cdn.ekluvya.guru").replace(/\/+$/, "");
const ttlSeconds = () => Math.min(3600, Math.max(60, Number(process.env.NOTES_URL_TTL_SECONDS) || 300));

// CloudFront's URL-safe base64.
const urlSafe = (b64) => b64.replace(/\+/g, "-").replace(/=/g, "_").replace(/\//g, "~");

// Pure apart from the key: signed URL for one object.
export function signCloudFrontUrl(url, expiresEpoch, privateKey, keyPairId) {
  const policy = JSON.stringify({ Statement: [{ Resource: url, Condition: { DateLessThan: { "AWS:EpochTime": expiresEpoch } } }] });
  const signature = crypto.createSign("RSA-SHA1").update(policy).sign(privateKey, "base64");
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}Expires=${expiresEpoch}&Signature=${urlSafe(signature)}&Key-Pair-Id=${keyPairId}`;
}

const view = (n, entitled) => ({
  id: String(n._id),
  chapter_id: String(n.chapter_id),
  title: n.title,
  language: n.language,
  page_count: n.page_count ?? null,
  file_size_bytes: n.file_size_bytes ?? null,
  is_free: Boolean(n.is_free),
  locked: !n.is_free && !entitled,
});

export async function listChapterNotes(userId, chapterId) {
  const [notes, entitlement] = await Promise.all([
    ChapterNote.find({ chapter_id: chapterId, is_active: true, is_archived: { $ne: true } }).sort({ order: 1 }).limit(50).lean(),
    getEntitlement(userId),
  ]);
  return notes.map((n) => view(n, entitlement.entitled));
}

export async function getDownloadUrl(userId, noteId, { owner = false } = {}) {
  const note = await ChapterNote.findOne({ _id: noteId, is_active: true, is_archived: { $ne: true } }).lean();
  if (!note) throw httpError("Notes not found", 404);
  // `owner`: the uploader previewing their own file (callers check created_by first).
  if (!owner && !note.is_free && !(await getEntitlement(userId)).entitled) {
    throw httpError("An active subscription is required to download these notes.", 402);
  }
  const expires = Math.floor(Date.now() / 1000) + ttlSeconds();
  if (localNotesMode()) {
    await ChapterNote.updateOne({ _id: note._id }, { $inc: { download_count: 1 } });
    return { url: localSignedPath(note._id, expires), expires_at: new Date(expires * 1000).toISOString(), title: note.title };
  }

  const keyPairId = process.env.CLOUDFRONT_KEY_PAIR_ID;
  if (!keyPairId || !fs.existsSync(keyPath())) throw httpError("Downloads are temporarily unavailable.", 503);

  const objectUrl = `${cdnBase()}/${String(note.s3_key).replace(/^\/+/, "").split("/").map(encodeURIComponent).join("/")}`;
  const url = signCloudFrontUrl(objectUrl, expires, fs.readFileSync(keyPath(), "utf8"), keyPairId);
  await ChapterNote.updateOne({ _id: note._id }, { $inc: { download_count: 1 } });
  return { url, expires_at: new Date(expires * 1000).toISOString(), title: note.title };
}

export async function createChapterNote(adminId, body) {
  const note = await ChapterNote.create({ ...body, created_by: adminId });
  return view(note.toObject(), true);
}

export async function archiveChapterNote(id) {
  const result = await ChapterNote.updateOne({ _id: id, is_archived: { $ne: true } }, { $set: { is_archived: true, is_active: false } });
  if (!result.matchedCount) throw httpError("Notes not found", 404);
  return { id: String(id), archived: true };
}

// teacher/admin PDF upload and the local-disk dev adapter.
// Keys are generated here (chapter-notes/<chapterId>/<uuid>.pdf); the uploaded file name is never used.
// Teachers may upload, but only admins may mark notes free.
export const NOTE_MAX_BYTES = () => Math.max(1, Number(process.env.CHAPTER_NOTE_MAX_MB) || 20) * 1024 * 1024;

export async function uploadChapterNote(user, role, file, fields) {
  if (!file?.buffer?.length) throw httpError("Attach a PDF file in the `file` field", 422);
  // Content check, not just the declared type: a PDF starts with "%PDF-".
  if (file.buffer.subarray(0, 5).toString("latin1") !== "%PDF-") throw httpError("The file is not a PDF", 415);
  const key = `chapter-notes/${fields.chapter_id}/${crypto.randomUUID()}.pdf`;
  await putPrivateObject({ key, body: file.buffer, contentType: "application/pdf" });
  const note = await ChapterNote.create({
    chapter_id: fields.chapter_id,
    content_type: fields.content_type,
    title: fields.title,
    language: fields.language,
    is_free: role === "admin" ? fields.is_free : false,
    order: fields.order,
    s3_key: key,
    file_size_bytes: file.buffer.length,
    created_by: user,
  });
  return view(note.toObject(), true);
}

// Local storage outside production: downloads are app-signed paths instead of CloudFront URLs.
const localNotesMode = () => storageMode() === "local" && process.env.NODE_ENV !== "production";
const localSignature = (id, expires) =>
  crypto.createHmac("sha256", process.env.JWT_SECRET || "dev-notes-signing").update(`chapter-note:${id}:${expires}`).digest("hex");
const localSignedPath = (id, expires) => `/api/chapter-notes/${id}/file?exp=${expires}&sig=${localSignature(id, expires)}`;

/** GET /api/chapter-notes/:id/file?exp=&sig= (local mode only). Returns { bytes, title } or throws. */
export async function readLocalSignedNote(id, exp, sig) {
  if (!localNotesMode()) throw httpError("Not found", 404);
  const expires = Number(exp);
  if (!Number.isInteger(expires) || expires < Math.floor(Date.now() / 1000)) throw httpError("This link has expired", 403);
  const expected = Buffer.from(localSignature(id, expires));
  const given = Buffer.from(String(sig || ""));
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) throw httpError("Invalid link", 403);
  const note = await ChapterNote.findOne({ _id: id, is_active: true, is_archived: { $ne: true } }).lean();
  if (!note) throw httpError("Notes not found", 404);
  const bytes = await readPrivateObject(note.s3_key);
  if (!bytes) throw httpError("File not found", 404);
  return { bytes, title: note.title };
}
