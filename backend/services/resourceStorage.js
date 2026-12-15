// Storage adapter for teacher resources. Modes (automatic; RESOURCE_STORAGE overrides only on a local DB or in production):
//   mock   any database that is not local and not a production deploy (staging): nothing is written anywhere
//   local  dev: LOCAL_PRIVATE_DIR through lib/objectStorage.js; previews are read back through an authenticated route
//   s3     production: private S3 bucket through lib/objectStorage.js, previews are CloudFront signed URLs
// Also validates files: allow-list of types, 15 MB cap, magic bytes must match the claimed type, safe file names.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { putPrivateObject, readPrivateObject, storageMode } from "../lib/objectStorage.js";
import { isProductionDeploy, mongoTarget } from "../lib/safety.js";
import { signCloudFrontUrl } from "./notesDownloadService.js";

export const MAX_BYTES = 15 * 1024 * 1024;
const TYPES = {
  "application/pdf": { ext: "pdf", magic: (b) => b.subarray(0, 5).toString("latin1") === "%PDF-" },
  "image/png": { ext: "png", magic: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  "image/jpeg": { ext: "jpg", magic: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": { ext: "docx", magic: (b) => b[0] === 0x50 && b[1] === 0x4b && (b[2] === 3 || b[2] === 5) },
};
export const resourceStorageMode = () => {
  // A shared non-production database (staging) is always mock: no override can make it upload anything.
  if (!isProductionDeploy() && !mongoTarget().local) return "mock";
  const forced = String(process.env.RESOURCE_STORAGE || "").toLowerCase();
  if (["mock", "local", "s3"].includes(forced)) return forced;
  return storageMode() === "local" ? "local" : "s3";
};

/** Throws {statusCode} unless the file is acceptable. Returns { mime, ext }. */
export function validateFile(file) {
  const fail = (message, statusCode = 422) => Object.assign(new Error(message), { statusCode });
  if (!file?.buffer?.length) throw fail("Choose a file to upload");
  if (file.size > MAX_BYTES || file.buffer.length > MAX_BYTES) throw fail("The file is larger than 15 MB", 413);
  const type = TYPES[file.mimetype];
  if (!type) throw fail("Only PDF, PNG, JPG and DOCX files are accepted", 415);
  if (!type.magic(file.buffer)) throw fail("The file content does not match its type", 415);
  return { mime: file.mimetype, ext: type.ext };
}

/** Display name: letters, digits, space, dot, dash, underscore only; never a path. */
export const safeFileName = (name, ext) => {
  const base = path.basename(String(name || "file")).replace(/\.[^.]*$/, "").replace(/[^\p{L}\p{N} _-]+/gu, "").trim().slice(0, 80) || "file";
  return `${base}.${ext}`;
};

export async function storeResource({ ownerId, buffer, mime, ext }) {
  const mode = resourceStorageMode();
  const key = `teacher-resources/${ownerId}/${crypto.randomUUID()}.${ext}`;
  if (mode === "mock") return { key, mode };
  await putPrivateObject({ key, body: buffer, contentType: mime });
  return { key, mode };
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
/** { url, expires_in, mode } for a stored resource. mock: url null. local: an authenticated API path. */
export function previewFor(resource) {
  const expires_in = 300;
  if (resource.storageMode === "mock") return { url: null, expires_in, mode: "mock" };
  if (resource.storageMode === "local") return { url: `/api/teacher/v2/resources/${resource._id}/content`, expires_in, mode: "local" };
  const keyFile = process.env.CLOUDFRONT_PRIVATE_KEY_PATH || path.join(__dirname, "../lib/private_key.pem");
  const keyPairId = process.env.CLOUDFRONT_KEY_PAIR_ID;
  if (!keyPairId || !fs.existsSync(keyFile)) throw Object.assign(new Error("Previews are temporarily unavailable"), { statusCode: 503 });
  const base = (process.env.NOTES_CDN_BASE || "https://cdn.ekluvya.guru").replace(/\/+$/, "");
  const url = signCloudFrontUrl(`${base}/${resource.storageKey.split("/").map(encodeURIComponent).join("/")}`, Math.floor(Date.now() / 1000) + expires_in, fs.readFileSync(keyFile, "utf8"), keyPairId);
  return { url, expires_in, mode: "s3" };
}

export const readLocal = (resource) => readPrivateObject(resource.storageKey);
