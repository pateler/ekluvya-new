// new file. Replaces aws-sdk v2 (end of support) with @aws-sdk/client-s3 v3 behind one function,
// plus a local-disk adapter for dev/test (STORAGE_MODE=local, the default outside production when S3 is not set).
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const LOCAL_UPLOAD_DIR = path.resolve(process.env.LOCAL_UPLOAD_DIR || path.join(__dirname, "..", "uploads"));

let client = null;
const s3Configured = () => Boolean((process.env.S3_BUCKET_IMAGES || process.env.S3_BUCKET) && process.env.S3_KEY_ID && process.env.S3_SECRET);

/** "s3" | "local". Production never falls back to local disk silently. */
export function storageMode() {
  const explicit = (process.env.STORAGE_MODE || "").toLowerCase();
  if (explicit === "s3" || explicit === "local") return explicit;
  // Staging never uploads for real (T3/T7), even when keys are present.
  if (String(process.env.DEPLOY_ENV || "").trim().toLowerCase() === "staging") return "local";
  if (s3Configured()) return "s3";
  return process.env.NODE_ENV === "production" ? "s3" : "local";
}

/** Keys are generated server-side; still refuse traversal or absolute paths. */
export function assertSafeKey(key) {
  if (typeof key !== "string" || !key || key.length > 500 || key.startsWith("/") || key.includes("..") || /[\\\0]/.test(key) || !/^[\w\-./ ]+$/.test(key)) {
    throw new Error("Unsafe storage key");
  }
  return key;
}

/**
 * Stores bytes and returns the public URL (CDN when configured).
 * @param {{ key: string, body: Buffer, contentType: string, bucket?: string, acl?: string }} opts
 */
export async function putObject({ key, body, contentType, bucket, acl }) {
  assertSafeKey(key);
  if (storageMode() === "local") {
    const target = path.join(LOCAL_UPLOAD_DIR, key);
    if (!target.startsWith(LOCAL_UPLOAD_DIR + path.sep)) throw new Error("Unsafe storage key");
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, body);
    return `/uploads/${key}`;
  }
  if (!s3Configured()) throw new Error("S3 configuration is missing (S3_BUCKET[_IMAGES], S3_KEY_ID, S3_SECRET)");
  client ??= new S3Client({
    region: process.env.S3_REGION || "ap-south-1",
    credentials: { accessKeyId: process.env.S3_KEY_ID, secretAccessKey: process.env.S3_SECRET },
  });
  const Bucket = bucket || process.env.S3_BUCKET_IMAGES || process.env.S3_BUCKET;
  await client.send(new PutObjectCommand({ Bucket, Key: key, Body: body, ContentType: contentType, ...(acl ? { ACL: acl } : {}) }));
  const base = process.env.CDN_URL || process.env.CLOUDFRONT_URL || process.env.S3_URL || "";
  return base ? `${base.replace(/\/$/, "")}/${key}` : `https://${Bucket}.s3.${process.env.S3_REGION || "ap-south-1"}.amazonaws.com/${key}`;
}

// private objects (paid chapter-notes PDFs). S3: the notes bucket
// (S3_NOTES_BUCKET, else S3_BUCKET) with no public ACL, read through CloudFront signed URLs.
// Local: LOCAL_PRIVATE_DIR (default backend/uploads-private, git-ignored), never served statically;
// read back through readPrivateObject by the signed-URL route in dev.
export const LOCAL_PRIVATE_DIR = path.resolve(process.env.LOCAL_PRIVATE_DIR || path.join(__dirname, "..", "uploads-private"));

const privatePath = (key) => {
  assertSafeKey(key);
  const target = path.join(LOCAL_PRIVATE_DIR, key);
  if (!target.startsWith(LOCAL_PRIVATE_DIR + path.sep)) throw new Error("Unsafe storage key");
  return target;
};

export async function putPrivateObject({ key, body, contentType }) {
  if (storageMode() === "local") {
    const target = privatePath(key);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, body);
    return { key, mode: "local" };
  }
  if (!s3Configured()) throw new Error("S3 configuration is missing (S3_BUCKET, S3_KEY_ID, S3_SECRET)");
  client ??= new S3Client({
    region: process.env.S3_REGION || "ap-south-1",
    credentials: { accessKeyId: process.env.S3_KEY_ID, secretAccessKey: process.env.S3_SECRET },
  });
  const Bucket = process.env.S3_NOTES_BUCKET || process.env.S3_BUCKET;
  await client.send(new PutObjectCommand({ Bucket, Key: key, Body: body, ContentType: contentType }));
  return { key, mode: "s3" };
}

/** Local mode only: the bytes of a private object, or null when it does not exist. */
export async function readPrivateObject(key) {
  try {
    return await fs.readFile(privatePath(key));
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}
