import multer from "multer";
import path from "path";
import fs from "fs";

// ─── Existing Profile Upload Configuration ──────────────────────────────
const uploadDir = "uploads/profiles";
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, "profile-" + uniqueSuffix + path.extname(file.originalname));
  },
});

const fileFilter = (req, file, cb) => {
  const allowedTypes = /jpeg|jpg|png|gif|webp/;
  const extname = allowedTypes.test(
    path.extname(file.originalname).toLowerCase(),
  );
  const mimetype = allowedTypes.test(file.mimetype);

  if (mimetype && extname) {
    return cb(null, true);
  } else {
    cb(new Error("Only image files are allowed"));
  }
};

export const upload = multer({
  storage: storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
  fileFilter: fileFilter,
});

// ─── NEW Suggestion Upload Configuration ────────────────────────────────
const suggestionUploadDir = "uploads/suggestions";
if (!fs.existsSync(suggestionUploadDir)) {
  fs.mkdirSync(suggestionUploadDir, { recursive: true });
}

const suggestionStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, suggestionUploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, "suggestion-" + uniqueSuffix + path.extname(file.originalname));
  },
});

export const uploadSuggestion = multer({
  storage: suggestionStorage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
  fileFilter: fileFilter, // reuse same file filter
});
