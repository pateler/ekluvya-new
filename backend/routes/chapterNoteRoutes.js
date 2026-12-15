// new file (F15). Mounted at /api/chapter-notes.
//   GET    /chapter/:chapterId     notes for a chapter (locked flag when not entitled)
//   GET    /:id/download           { url, expires_at } short-lived signed URL
//   POST   /                       admin: { chapter_id, content_type, title, s3_key, is_free?, language?, page_count?, file_size_bytes?, order? }
//   DELETE /:id                    admin: archive
//   POST   /upload                 teacher or admin, multipart: file (PDF) + chapter_id, content_type, title,
//                                  language?, is_free? (admin only), order?   (P4)
//   GET    /:id/file?exp=&sig=     local storage in dev only: the PDF behind a short-lived signed link (P4)
import express from "express";
import multer from "multer";
import { z } from "zod";
import { sendRsp } from "../lib/response.js";
import { getUserRole } from "../lib/roles.js";
import { NOTE_MAX_BYTES, readLocalSignedNote, uploadChapterNote } from "../services/notesDownloadService.js";
import { assertOwnChapter } from "../services/teacherScope.js";
import { anyAuth } from "../middleware/anyAuth.js";
import { requireRole } from "../middleware/rbac.js";
import { writeLimiter } from "../middleware/rateLimiters.js";
import { validateLegacy } from "../middleware/v1Validate.js";
import { idParams, objectId } from "../lib/featureSchemas.js";
import { archive, create, download, listForChapter } from "../controllers/chapterNoteController.js";

const router = express.Router();
const admin = [anyAuth, requireRole("admin"), writeLimiter];

router.get("/chapter/:chapterId", anyAuth, validateLegacy({ params: idParams("chapterId") }), listForChapter);
router.get("/:id/download", anyAuth, writeLimiter, validateLegacy({ params: idParams("id") }), download);
router.post(
  "/",
  ...admin,
  validateLegacy({
    body: z.object({
      chapter_id: objectId,
      content_type: z.enum(["lesson", "episode"]),
      title: z.string().trim().min(2).max(200),
      s3_key: z.string().trim().min(3).max(500).regex(/^[\w\-./ ]+\.pdf$/i, "s3_key must be a .pdf object key"),
      is_free: z.boolean().default(false),
      language: z.enum(["en", "hi"]).default("en"),
      page_count: z.coerce.number().int().min(1).max(2000).optional(),
      file_size_bytes: z.coerce.number().int().min(1).optional(),
      order: z.coerce.number().int().min(0).default(0),
    }),
  }),
  create,
);
router.delete("/:id", ...admin, validateLegacy({ params: idParams("id") }), archive);

// teacher-or-admin PDF upload. Memory storage (the file goes straight to private
// storage), one file, size cap CHAPTER_NOTE_MAX_MB (default 20), PDF by declared type and by content.
const pdfUpload = (req, res, next) =>
  multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: NOTE_MAX_BYTES(), files: 1, fields: 12, fieldSize: 4096 },
    fileFilter: (_req, file, cb) =>
      file.mimetype === "application/pdf" ? cb(null, true) : cb(Object.assign(new Error("Only PDF files are accepted"), { statusCode: 415 })),
  }).single("file")(req, res, (error) => {
    if (!error) return next();
    if (error.code === "LIMIT_FILE_SIZE") return sendRsp(res, 413, `The PDF is larger than ${NOTE_MAX_BYTES() / 1048576} MB`);
    if (error.statusCode === 415) return sendRsp(res, 415, error.message);
    return sendRsp(res, 400, "Could not read the upload");
  });
const formBool = z.preprocess((v) => v === true || v === "true" || v === "1", z.boolean());
router.post(
  "/upload",
  anyAuth,
  requireRole("teacher", "admin"),
  writeLimiter,
  pdfUpload,
  validateLegacy({
    body: z.object({
      chapter_id: objectId,
      content_type: z.enum(["lesson", "episode"]),
      title: z.string().trim().min(2).max(200),
      language: z.enum(["en", "hi"]).default("en"),
      is_free: formBool.default(false),
      order: z.coerce.number().int().min(0).default(0),
    }),
  }),
  async (req, res) => {
    try {
      // Teachers upload only for chapters of their assigned classes and subjects.
      if (getUserRole(req.user) === "teacher") await assertOwnChapter(req.user._id, req.body.chapter_id);
      const note = await uploadChapterNote(req.user._id, getUserRole(req.user), req.file, req.body);
      return sendRsp(res, 200, "Notes uploaded", note);
    } catch (error) {
      if (!error.statusCode) console.error("chapter note upload:", error.message);
      return sendRsp(res, error.statusCode || 500, error.statusCode ? error.message : "Upload failed");
    }
  },
);

router.get("/:id/file", validateLegacy({ params: idParams("id") }), async (req, res) => {
  try {
    const { bytes, title } = await readLocalSignedNote(req.params.id, req.query.exp, req.query.sig);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="${String(title).replace(/[^\w .-]/g, "_").slice(0, 80)}.pdf"`);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "private, no-store");
    return res.send(bytes);
  } catch (error) {
    return sendRsp(res, error.statusCode || 500, error.statusCode ? error.message : "Download failed");
  }
});

export default router;
