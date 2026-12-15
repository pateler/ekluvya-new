// new file. Replaces connect-multiparty (multiparty has unpatched ReDoS/DoS advisories) with multer.
// Keeps the old shape the controllers read: req.files.<field> is ONE file object (not an array); text fields stay in req.body.
import multer from "multer";

const IMAGE_TYPES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif"]);

export function multipartCompat({ fields = ["profile_picture", "file"], maxBytes = 5 * 1024 * 1024, allowed = IMAGE_TYPES } = {}) {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxBytes, files: fields.length, fields: 50 },
    fileFilter: (_req, file, cb) => cb(null, allowed.has(file.mimetype)),
  }).fields(fields.map((name) => ({ name, maxCount: 1 })));
  return (req, res, next) =>
    upload(req, res, (err) => {
      if (err) return res.status(err.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({ statusCode: err.code === "LIMIT_FILE_SIZE" ? 413 : 400, message: err.message, status: "error", response: null, error: true });
      if (req.files && !Array.isArray(req.files)) {
        for (const k of Object.keys(req.files)) req.files[k] = req.files[k][0];
      }
      next();
    });
}
