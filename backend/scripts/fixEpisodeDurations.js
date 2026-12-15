/**
 * Audit and fix `video_duration` in the `shoseriesepisodes` collection.
 *
 * For every episode it measures the real duration of the video and compares it
 * with the value stored in the DB:
 *   1. HLS playlist (hls_playlist_url) -> sum of all #EXTINF segment durations
 *   2. Fallback: ffprobe on video_url (mp4) or on the HLS URL
 *
 * DRY-RUN IS THE DEFAULT. Nothing is written to the DB unless --apply is passed.
 *
 * Usage (run from the backend folder, MONGO_URI must be in backend/.env):
 *   node scripts/fixEpisodeDurations.js                      # dry run, all episodes
 *   node scripts/fixEpisodeDurations.js --limit=100          # dry run, first 100
 *   node scripts/fixEpisodeDurations.js --limit=50 --cross-check   # compare HLS vs ffprobe
 *   node scripts/fixEpisodeDurations.js --ids=684026388ba572815f6642a5,6840...
 *   node scripts/fixEpisodeDurations.js --apply              # actually update the DB
 *   node scripts/fixEpisodeDurations.js --from-id=<ObjectId> # resume after <ObjectId>
 *   node scripts/fixEpisodeDurations.js --rollback=<backupCollection>          # dry run
 *   node scripts/fixEpisodeDurations.js --rollback=<backupCollection> --apply  # restore
 *
 * Options:
 *   --apply                 Write changes to the DB (otherwise dry run)
 *   --limit=N               Process at most N episodes (0 = all, default 0)
 *   --from-id=<ObjectId>    Start after this _id (resume support)
 *   --ids=a,b,c             Only process these episode _ids
 *   --active-only           Only is_active:true, is_archived:false episodes
 *   --concurrency=N         Parallel duration checks (default 10)
 *   --tolerance=S           Allowed difference in seconds before "mismatch" (default 2)
 *   --chunk-size=N          Episodes read from DB per chunk (default 200)
 *   --timeout=MS            HTTP timeout per request (default 15000)
 *   --retries=N             Retries for network errors / 429 / 5xx (default 3)
 *   --max-duration=S        Durations above this are treated as invalid (default 21600 = 6h)
 *   --no-ffprobe            Never fall back to ffprobe
 *   --ffprobe-path=PATH     ffprobe binary (default: env FFPROBE_PATH or "ffprobe" on PATH)
 *   --cross-check           Also run ffprobe for every episode and report it (use with --limit)
 *   --out-dir=PATH          Where reports are written (default scripts/output)
 *   --collection=NAME       Collection to process (default shoseriesepisodes)
 *   --rollback=NAME         Restore old values from a backup collection created by --apply
 *   --no-signed-cookies     Do not send CloudFront signed cookies to cdn.ekluvya.guru
 *
 * Protected videos on cdn.ekluvya.guru need CloudFront signed cookies. The script signs
 * them itself, the same way routes/cloudfrontRoutes.js does (lib/private_key.pem and
 * CLOUDFRONT_KEY_PAIR_ID). They are sent only to cdn.ekluvya.guru, kept in memory and
 * never written to reports or logs.
 *
 * Output (per run, in <out-dir>/duration-fix-<timestamp>/):
 *   report.csv       one row per episode checked
 *   checkpoint.json  last processed _id (for --from-id resume)
 *   summary.json     config, counts, backup collection name
 *
 * In --apply mode, before each DB update batch, the old values are saved to a
 * backup collection named episode_duration_backup_<timestamp> so the run can be
 * rolled back with --rollback=<that name>.
 */

import dotenv from "dotenv";
import mongoose from "mongoose";
import axios from "axios";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, "..", ".env") });

const { ObjectId } = mongoose.Types;

// ---------------------------------------------------------------------------
// CLI arguments
// ---------------------------------------------------------------------------

const KNOWN_FLAGS = new Set([
  "apply",
  "limit",
  "from-id",
  "ids",
  "active-only",
  "concurrency",
  "tolerance",
  "chunk-size",
  "timeout",
  "retries",
  "max-duration",
  "no-ffprobe",
  "ffprobe-path",
  "cross-check",
  "out-dir",
  "collection",
  "rollback",
  "no-signed-cookies",
]);

function parseArgs(list) {
  const args = {};
  for (const raw of list) {
    if (!raw.startsWith("--")) throw new Error(`Unexpected argument: ${raw}`);
    const [key, ...rest] = raw.slice(2).split("=");
    if (!KNOWN_FLAGS.has(key)) throw new Error(`Unknown option: --${key}`);
    args[key] = rest.length ? rest.join("=") : true;
  }
  return args;
}

const argv = parseArgs(process.argv.slice(2));

function numArg(name, def, { min = 0 } = {}) {
  if (argv[name] === undefined) return def;
  const n = Number(argv[name]);
  if (!Number.isFinite(n) || n < min) throw new Error(`Invalid value for --${name}: ${argv[name]}`);
  return n;
}

const CONFIG = {
  apply: argv.apply === true,
  limit: numArg("limit", 0),
  fromId: typeof argv["from-id"] === "string" ? argv["from-id"] : null,
  ids:
    typeof argv.ids === "string"
      ? argv.ids
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : null,
  activeOnly: argv["active-only"] === true,
  concurrency: numArg("concurrency", 10, { min: 1 }),
  tolerance: numArg("tolerance", 2),
  chunkSize: numArg("chunk-size", 200, { min: 1 }),
  timeoutMs: numArg("timeout", 15000, { min: 1000 }),
  retries: numArg("retries", 3),
  maxDuration: numArg("max-duration", 6 * 3600, { min: 1 }),
  useFfprobe: argv["no-ffprobe"] !== true,
  ffprobePath:
    typeof argv["ffprobe-path"] === "string" ? argv["ffprobe-path"] : process.env.FFPROBE_PATH || "ffprobe",
  crossCheck: argv["cross-check"] === true,
  outDir: typeof argv["out-dir"] === "string" ? path.resolve(argv["out-dir"]) : path.join(__dirname, "output"),
  collection: typeof argv.collection === "string" ? argv.collection : "shoseriesepisodes",
  rollback: typeof argv.rollback === "string" ? argv.rollback : null,
  signedCookies: argv["no-signed-cookies"] !== true,
};

if (CONFIG.fromId && !mongoose.isValidObjectId(CONFIG.fromId)) {
  throw new Error(`--from-id is not a valid ObjectId: ${CONFIG.fromId}`);
}
for (const id of CONFIG.ids || []) {
  if (!mongoose.isValidObjectId(id)) throw new Error(`--ids contains an invalid ObjectId: ${id}`);
}

// ---------------------------------------------------------------------------
// Ctrl+C handling: finish the current chunk, write checkpoint, then stop.
// ---------------------------------------------------------------------------

let stopRequested = false;
process.on("SIGINT", () => {
  if (stopRequested) {
    console.warn("\nForced exit.");
    process.exit(130);
  }
  stopRequested = true;
  console.warn("\nStop requested - finishing the current chunk (press Ctrl+C again to force)...");
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ---------------------------------------------------------------------------
// Duration sources
// ---------------------------------------------------------------------------

const http = axios.create({
  timeout: CONFIG.timeoutMs,
  responseType: "text",
  transformResponse: [(data) => data],
  maxRedirects: 5,
  headers: { "User-Agent": "duration-audit-script/1.0" },
});

// ---------------------------------------------------------------------------
// CloudFront signed cookies for our own CDN
// (same scheme as /get-signed-cookies in routes/cloudfrontRoutes.js)
// ---------------------------------------------------------------------------

const OWN_CDN_HOST = "cdn.ekluvya.guru";
const CF_PRIVATE_KEY_PATH = path.join(__dirname, "..", "lib", "private_key.pem");
const CF_KEY_PAIR_ID = process.env.CLOUDFRONT_KEY_PAIR_ID || "K20O6W8XN6QWHN";
const CF_COOKIE_TTL_SECONDS = 6 * 60 * 60;
const CF_RENEW_BEFORE_SECONDS = 30 * 60;

let cfPrivateKey = null;
let cfCookie = null; // { header, expiresEpoch } - memory only, never logged

const cfEncode = (value) => value.replace(/\+/g, "-").replace(/=/g, "_").replace(/\//g, "~");

/** Loads the signing key. Returns a status line for the banner. */
function initSignedCookies() {
  if (!CONFIG.signedCookies) return "disabled (--no-signed-cookies)";
  if (!fs.existsSync(CF_PRIVATE_KEY_PATH)) {
    return `NOT AVAILABLE - key not found at ${CF_PRIVATE_KEY_PATH}; protected videos will fail`;
  }
  cfPrivateKey = fs.readFileSync(CF_PRIVATE_KEY_PATH, "utf8");
  getCdnCookieHeader(); // fail fast if the key cannot sign
  return `enabled for ${OWN_CDN_HOST} (key pair ${CF_KEY_PAIR_ID})`;
}

/** Cookie header value for cdn.ekluvya.guru, renewed shortly before it expires. */
function getCdnCookieHeader() {
  if (!cfPrivateKey) return null;

  const now = Math.floor(Date.now() / 1000);
  if (cfCookie && cfCookie.expiresEpoch - now > CF_RENEW_BEFORE_SECONDS) return cfCookie.header;

  const expiresEpoch = now + CF_COOKIE_TTL_SECONDS;
  const policy = JSON.stringify({
    Statement: [
      {
        Resource: `https://${OWN_CDN_HOST}/*`,
        Condition: { DateLessThan: { "AWS:EpochTime": expiresEpoch } },
      },
    ],
  }).replace(/\//g, "\\/");
  const signature = crypto.createSign("RSA-SHA1").update(policy).sign(cfPrivateKey, "base64");

  const header = [
    `CloudFront-Key-Pair-Id=${CF_KEY_PAIR_ID}`,
    `CloudFront-Policy=${cfEncode(Buffer.from(policy).toString("base64"))}`,
    `CloudFront-Signature=${cfEncode(signature)}`,
  ].join("; ");
  cfCookie = { header, expiresEpoch };
  return header;
}

function isOwnCdnUrl(url) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && u.hostname === OWN_CDN_HOST;
  } catch {
    return false;
  }
}

/** Signed cookie only for cdn.ekluvya.guru; nothing for any other host. */
function cdnCookieFor(url) {
  return isOwnCdnUrl(url) ? getCdnCookieHeader() : null;
}

function cleanUrl(value) {
  if (typeof value !== "string") return null;
  const url = value.trim();
  return /^https?:\/\//i.test(url) ? url : null;
}

async function fetchText(url) {
  let lastErr;
  for (let attempt = 0; attempt <= CONFIG.retries; attempt++) {
    try {
      const cookie = cdnCookieFor(url);
      const res = await http.get(url, cookie ? { headers: { Cookie: cookie } } : undefined);
      return String(res.data ?? "");
    } catch (err) {
      lastErr = err;
      const status = err.response?.status;
      const retryable = !status || status === 429 || status >= 500;
      if (!retryable || attempt === CONFIG.retries) break;
      await sleep(500 * 2 ** attempt);
    }
  }
  const status = lastErr?.response?.status;
  throw new Error(status ? `HTTP ${status}` : lastErr?.code || lastErr?.message || "request failed");
}

/**
 * Returns { seconds, segments, endlist } for an HLS URL.
 * Handles master playlists (follows the first variant) and media playlists.
 */
async function getHlsDuration(url, depth = 0) {
  if (depth > 2) throw new Error("too many nested playlists");

  const text = await fetchText(url);
  if (!text.trimStart().startsWith("#EXTM3U")) throw new Error("response is not an m3u8 playlist");

  const lines = text.split(/\r?\n/).map((l) => l.trim());

  // Master playlist -> follow the first variant (all variants share the same timeline).
  const streamInfIdx = lines.findIndex((l) => l.startsWith("#EXT-X-STREAM-INF"));
  if (streamInfIdx !== -1) {
    let variantUri = null;
    for (let i = streamInfIdx + 1; i < lines.length; i++) {
      if (lines[i] && !lines[i].startsWith("#")) {
        variantUri = lines[i];
        break;
      }
    }
    if (!variantUri) throw new Error("master playlist has no variant URI");
    return getHlsDuration(new URL(variantUri, url).toString(), depth + 1);
  }

  // Media playlist -> sum segment durations.
  let seconds = 0;
  let segments = 0;
  for (const line of lines) {
    const m = line.match(/^#EXTINF:\s*([0-9]*\.?[0-9]+)/);
    if (m) {
      seconds += parseFloat(m[1]);
      segments++;
    }
  }
  if (!segments) throw new Error("no #EXTINF segments in media playlist");
  return { seconds, segments, endlist: lines.includes("#EXT-X-ENDLIST") };
}

/** Runs ffprobe (no shell, URL passed as a plain argument). */
function getFfprobeDuration(url) {
  const args = ["-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1"];
  const cookie = cdnCookieFor(url);
  if (cookie) args.push("-headers", `Cookie: ${cookie}\r\n`); // also used for HLS segment requests
  args.push(url);

  return new Promise((resolve, reject) => {
    execFile(
      CONFIG.ffprobePath,
      args,
      { timeout: 120000, windowsHide: true, maxBuffer: 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err) {
          // Never use err.message: it contains the full command line, including the cookie.
          const firstLine = String(stderr || "").trim().split(/\r?\n/)[0];
          const msg = firstLine || (err.killed ? "timed out" : `exit code ${err.code}`);
          return reject(new Error(`ffprobe failed: ${msg}`));
        }
        const seconds = parseFloat(String(stdout).trim());
        if (!Number.isFinite(seconds)) return reject(new Error("ffprobe returned no duration"));
        resolve(seconds);
      }
    );
  });
}

/**
 * Determines the actual duration of an episode.
 * Returns { seconds, source, segments, notes[], noSource }.
 */
async function resolveActualDuration(doc) {
  const hls = cleanUrl(doc.hls_playlist_url);
  const mp4 = cleanUrl(doc.video_url);
  const notes = [];

  if (doc.hls_playlist_url && !hls) notes.push("hls_playlist_url is not an http(s) URL");
  if (doc.video_url && !mp4) notes.push("video_url is not an http(s) URL");

  if (!hls && !mp4) return { seconds: null, source: "", notes, noSource: true };

  if (hls) {
    try {
      const r = await getHlsDuration(hls);
      if (!r.endlist) notes.push("playlist has no #EXT-X-ENDLIST");
      return { seconds: r.seconds, source: "hls", segments: r.segments, notes };
    } catch (err) {
      notes.push(`hls: ${err.message}`);
    }
  }

  if (CONFIG.useFfprobe) {
    const candidates = [
      ["mp4", mp4],
      ["hls", hls],
    ];
    for (const [label, url] of candidates) {
      if (!url) continue;
      try {
        return { seconds: await getFfprobeDuration(url), source: `ffprobe:${label}`, notes };
      } catch (err) {
        notes.push(`ffprobe(${label}): ${err.message}`);
      }
    }
  }

  return { seconds: null, source: "", notes };
}

// ---------------------------------------------------------------------------
// Comparison
// ---------------------------------------------------------------------------

/** Converts the stored value ("209", "209.4", "03:29", "00:03:29", 209) to seconds, or null if invalid. */
function parseStoredDuration(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return Number.isFinite(value) && value > 0 ? value : null;

  const s = String(value).trim();
  if (/^\d+(\.\d+)?$/.test(s)) {
    const n = parseFloat(s);
    return n > 0 ? n : null;
  }
  if (/^\d{1,3}(:\d{1,2}){1,2}(\.\d+)?$/.test(s)) {
    const n = s.split(":").reduce((acc, part) => acc * 60 + parseFloat(part), 0);
    return n > 0 ? n : null;
  }
  return null;
}

/**
 * Status values:
 *   ok             stored value within tolerance -> skip
 *   mismatch       stored value differs by more than tolerance -> update
 *   missing_in_db  stored value empty/0/invalid -> update
 *   no_source      no usable URL on the episode -> log only
 *   fetch_failed   could not determine actual duration -> log only
 */
function classify(doc, actual) {
  if (actual.noSource) return { status: "no_source" };
  if (actual.seconds === null) return { status: "fetch_failed" };
  if (actual.seconds <= 0 || actual.seconds > CONFIG.maxDuration) {
    return { status: "fetch_failed", note: `implausible duration ${actual.seconds}` };
  }

  const newValue = String(Math.round(actual.seconds));
  const stored = parseStoredDuration(doc.video_duration);
  if (stored === null) return { status: "missing_in_db", newValue };

  const diff = Math.abs(stored - actual.seconds);
  if (diff <= CONFIG.tolerance) return { status: "ok", diff };
  return { status: "mismatch", newValue, diff };
}

async function checkEpisode(doc) {
  const row = {
    _id: String(doc._id),
    title: doc.title || "",
    status: "",
    old_duration: doc.video_duration ?? "",
    actual_seconds: "",
    new_duration: "",
    diff_seconds: "",
    source: "",
    applied: "",
    ffprobe_seconds: "",
    note: "",
    // internal, not written to CSV
    _doc: doc,
  };

  try {
    const actual = await resolveActualDuration(doc);
    const result = classify(doc, actual);
    const notes = [...actual.notes];
    if (result.note) notes.push(result.note);

    row.status = result.status;
    row.actual_seconds = actual.seconds !== null ? actual.seconds.toFixed(3) : "";
    row.new_duration = result.newValue || "";
    row.diff_seconds = result.diff !== undefined ? result.diff.toFixed(3) : "";
    row.source = actual.source + (actual.segments ? ` (${actual.segments} segments)` : "");

    if (CONFIG.crossCheck) {
      const url = cleanUrl(doc.video_url) || cleanUrl(doc.hls_playlist_url);
      if (url) {
        try {
          row.ffprobe_seconds = (await getFfprobeDuration(url)).toFixed(3);
        } catch (err) {
          row.ffprobe_seconds = "ERR";
          notes.push(`cross-check: ${err.message}`);
        }
      }
    }
    row.note = notes.join(" | ");
  } catch (err) {
    row.status = "fetch_failed";
    row.note = `unexpected error: ${err.message}`;
  }
  return row;
}

async function mapWithConcurrency(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const i = next++;
      if (i >= items.length) return;
      results[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return results;
}

// ---------------------------------------------------------------------------
// Reporting helpers
// ---------------------------------------------------------------------------

const CSV_COLUMNS = [
  "_id",
  "title",
  "status",
  "old_duration",
  "actual_seconds",
  "new_duration",
  "diff_seconds",
  "source",
  "applied",
  "ffprobe_seconds",
  "note",
];

function csvCell(value) {
  const s = value === null || value === undefined ? "" : String(value);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function csvLine(row) {
  return CSV_COLUMNS.map((c) => csvCell(row[c])).join(",") + "\n";
}

function maskUri(uri) {
  return String(uri).replace(/\/\/([^@/]+)@/, "//***@");
}

function writeJson(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
}

// ---------------------------------------------------------------------------
// Apply updates (only with --apply)
// ---------------------------------------------------------------------------

async function applyUpdates(col, backupCol, rows, runId) {
  const now = new Date();

  // 1) Backup old values first.
  await backupCol.insertMany(
    rows.map((r) => ({
      episode_id: r._doc._id,
      title: r._doc.title,
      had_field: Object.prototype.hasOwnProperty.call(r._doc, "video_duration"),
      old_video_duration: r._doc.video_duration ?? null,
      new_video_duration: r.new_duration,
      status: r.status,
      run_id: runId,
      created_at: now,
    })),
    { ordered: true }
  );

  // 2) Update only if the stored value is still what we read (protects concurrent edits).
  //    Native driver -> no mongoose hooks, updated_at is left unchanged.
  const ops = rows.map((r) => {
    const hadField = Object.prototype.hasOwnProperty.call(r._doc, "video_duration");
    const filter = hadField
      ? { _id: r._doc._id, video_duration: r._doc.video_duration }
      : { _id: r._doc._id, video_duration: { $exists: false } };
    return { updateOne: { filter, update: { $set: { video_duration: r.new_duration } } } };
  });
  await col.bulkWrite(ops, { ordered: false });

  // 3) Verify by reading back.
  const current = await col
    .find({ _id: { $in: rows.map((r) => r._doc._id) } }, { projection: { video_duration: 1 } })
    .toArray();
  const byId = new Map(current.map((d) => [String(d._id), d.video_duration]));
  let applied = 0;
  for (const r of rows) {
    if (byId.get(r._id) === r.new_duration) {
      r.applied = "yes";
      applied++;
    } else {
      r.applied = "no";
      r.note = [r.note, "not updated: value changed in DB during run"].filter(Boolean).join(" | ");
    }
  }
  return applied;
}

// ---------------------------------------------------------------------------
// Main fix flow
// ---------------------------------------------------------------------------

async function runFix(db, runDir, runId) {
  const col = db.collection(CONFIG.collection);
  const backupName = `episode_duration_backup_${runId.replace(/[^0-9A-Za-z]/g, "_")}`;
  const backupCol = db.collection(backupName);

  const baseFilter = {};
  if (CONFIG.activeOnly) Object.assign(baseFilter, { is_active: true, is_archived: false });
  if (CONFIG.ids) baseFilter._id = { $in: CONFIG.ids.map((id) => new ObjectId(id)) };

  let lastId = CONFIG.fromId ? new ObjectId(CONFIG.fromId) : null;

  const buildFilter = () => {
    const filter = { ...baseFilter };
    if (lastId) filter._id = { ...(baseFilter._id || {}), $gt: lastId };
    return filter;
  };

  const totalMatching = await col.countDocuments(buildFilter());
  const totalToScan = CONFIG.limit ? Math.min(CONFIG.limit, totalMatching) : totalMatching;
  console.log(`Episodes to scan: ${totalToScan}${CONFIG.limit ? ` (limit ${CONFIG.limit})` : ""}`);
  if (CONFIG.apply) console.log(`Backup collection: ${backupName}`);

  const reportPath = path.join(runDir, "report.csv");
  const report = fs.createWriteStream(reportPath, { encoding: "utf8" });
  report.write("﻿" + CSV_COLUMNS.join(",") + "\n"); // BOM so Excel reads UTF-8

  const counts = { ok: 0, mismatch: 0, missing_in_db: 0, no_source: 0, fetch_failed: 0 };
  let processed = 0;
  let updatesQueued = 0;
  let updatesApplied = 0;
  const startedAt = Date.now();

  while (!stopRequested) {
    const remaining = CONFIG.limit ? CONFIG.limit - processed : CONFIG.chunkSize;
    if (remaining <= 0) break;

    const docs = await col
      .find(buildFilter(), { projection: { title: 1, video_duration: 1, hls_playlist_url: 1, video_url: 1 } })
      .sort({ _id: 1 })
      .limit(Math.min(CONFIG.chunkSize, remaining))
      .toArray();
    if (!docs.length) break;

    const rows = await mapWithConcurrency(docs, CONFIG.concurrency, checkEpisode);

    const toUpdate = rows.filter((r) => (r.status === "mismatch" || r.status === "missing_in_db") && r.new_duration);
    updatesQueued += toUpdate.length;
    if (CONFIG.apply && toUpdate.length) {
      updatesApplied += await applyUpdates(col, backupCol, toUpdate, runId);
    } else if (!CONFIG.apply) {
      for (const r of toUpdate) r.applied = "dry-run";
    }

    for (const r of rows) {
      counts[r.status] = (counts[r.status] || 0) + 1;
      report.write(csvLine(r));
    }

    processed += docs.length;
    lastId = docs[docs.length - 1]._id;
    writeJson(path.join(runDir, "checkpoint.json"), { lastId: String(lastId), processed, at: new Date() });

    const secs = (Date.now() - startedAt) / 1000;
    console.log(
      `[${processed}/${totalToScan}] ok=${counts.ok} mismatch=${counts.mismatch} missing=${counts.missing_in_db} ` +
        `no_source=${counts.no_source} failed=${counts.fetch_failed} ` +
        `${CONFIG.apply ? `updated=${updatesApplied} ` : ""}| ${(processed / secs).toFixed(1)}/s | lastId=${lastId}`
    );
  }

  await new Promise((resolve) => report.end(resolve));

  const summary = {
    mode: CONFIG.apply ? "APPLY" : "DRY-RUN",
    runId,
    collection: CONFIG.collection,
    config: { ...CONFIG },
    processed,
    counts,
    updatesNeeded: updatesQueued,
    updatesApplied: CONFIG.apply ? updatesApplied : 0,
    backupCollection: CONFIG.apply && updatesQueued ? backupName : null,
    lastId: lastId ? String(lastId) : null,
    stoppedEarly: stopRequested,
    durationSeconds: Math.round((Date.now() - startedAt) / 1000),
  };
  writeJson(path.join(runDir, "summary.json"), summary);

  console.log("\n========== SUMMARY ==========");
  console.log(`Mode:            ${summary.mode}`);
  console.log(`Processed:       ${processed}`);
  console.log(`ok:              ${counts.ok}`);
  console.log(`mismatch:        ${counts.mismatch}`);
  console.log(`missing_in_db:   ${counts.missing_in_db}`);
  console.log(`no_source:       ${counts.no_source}`);
  console.log(`fetch_failed:    ${counts.fetch_failed}`);
  console.log(`Updates needed:  ${updatesQueued}`);
  if (CONFIG.apply) {
    console.log(`Updates applied: ${updatesApplied}`);
    if (summary.backupCollection) {
      console.log(`Backup:          ${backupName}`);
      console.log(`Rollback with:   node scripts/fixEpisodeDurations.js --rollback=${backupName} --apply`);
    }
  } else {
    console.log("No changes were written (dry run). Re-run with --apply to update the DB.");
  }
  console.log(`Report:          ${reportPath}`);
  if (stopRequested && lastId) console.log(`Resume with:     --from-id=${lastId}`);
}

// ---------------------------------------------------------------------------
// Rollback flow
// ---------------------------------------------------------------------------

async function runRollback(db, runDir) {
  const col = db.collection(CONFIG.collection);
  const backupCol = db.collection(CONFIG.rollback);

  const total = await backupCol.countDocuments();
  if (!total) throw new Error(`Backup collection "${CONFIG.rollback}" is empty or does not exist`);
  console.log(`Backup entries: ${total}`);

  let restorable = 0;
  let restored = 0;
  let skipped = 0;

  const processBatch = async (batch) => {
    const current = await col
      .find({ _id: { $in: batch.map((b) => b.episode_id) } }, { projection: { video_duration: 1 } })
      .toArray();
    const byId = new Map(current.map((d) => [String(d._id), d.video_duration]));

    // Only restore episodes that still hold the value this script wrote.
    const eligible = batch.filter((b) => byId.get(String(b.episode_id)) === b.new_video_duration);
    skipped += batch.length - eligible.length;
    restorable += eligible.length;

    if (CONFIG.apply && eligible.length) {
      const ops = eligible.map((b) => ({
        updateOne: {
          filter: { _id: b.episode_id, video_duration: b.new_video_duration },
          update: b.had_field
            ? { $set: { video_duration: b.old_video_duration } }
            : { $unset: { video_duration: "" } },
        },
      }));
      const res = await col.bulkWrite(ops, { ordered: false });
      restored += res.modifiedCount;
    }
  };

  let batch = [];
  for await (const b of backupCol.find({}).sort({ _id: 1 })) {
    batch.push(b);
    if (batch.length >= 500) {
      await processBatch(batch);
      batch = [];
    }
  }
  if (batch.length) await processBatch(batch);

  const summary = {
    mode: CONFIG.apply ? "APPLY" : "DRY-RUN",
    backupCollection: CONFIG.rollback,
    total,
    restorable,
    restored,
    skippedBecauseChangedSince: skipped,
  };
  writeJson(path.join(runDir, "summary.json"), summary);

  console.log("\n========== ROLLBACK SUMMARY ==========");
  console.log(`Mode:        ${summary.mode}`);
  console.log(`Restorable:  ${restorable}`);
  console.log(`Skipped:     ${skipped} (value changed after the fix run)`);
  if (CONFIG.apply) console.log(`Restored:    ${restored}`);
  else console.log("No changes were written (dry run). Re-run with --apply to restore.");
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

async function main() {
  if (!process.env.MONGO_URI) throw new Error("MONGO_URI is not set (expected in backend/.env)");

  const runId = new Date().toISOString().replace(/[:.]/g, "-");
  const runDir = path.join(CONFIG.outDir, `${CONFIG.rollback ? "rollback" : "duration-fix"}-${runId}`);
  fs.mkdirSync(runDir, { recursive: true });

  const cookieStatus = CONFIG.rollback ? "not needed" : initSignedCookies();

  await mongoose.connect(process.env.MONGO_URI);
  const db = mongoose.connection.db;

  console.log("=======================================");
  console.log(`Mode:       ${CONFIG.apply ? "APPLY (DB WILL BE UPDATED)" : "DRY-RUN (no DB writes)"}`);
  console.log(`Task:       ${CONFIG.rollback ? `rollback from ${CONFIG.rollback}` : "fix video_duration"}`);
  console.log(`Database:   ${maskUri(process.env.MONGO_URI).split("?")[0]} -> ${db.databaseName}`);
  console.log(`Collection: ${CONFIG.collection}`);
  console.log(`CDN auth:   ${cookieStatus}`);
  console.log(`Output:     ${runDir}`);
  console.log("=======================================");

  try {
    if (CONFIG.apply) {
      console.log("Starting in 10 seconds... press Ctrl+C to abort.");
      for (let i = 0; i < 10 && !stopRequested; i++) await sleep(1000);
      if (stopRequested) {
        console.log("Aborted before any changes.");
        return;
      }
    }

    if (CONFIG.rollback) await runRollback(db, runDir);
    else await runFix(db, runDir, runId);
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error("FAILED:", err.message);
  process.exitCode = 1;
  mongoose.disconnect().catch(() => {});
});
