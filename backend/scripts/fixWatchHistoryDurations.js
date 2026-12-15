/**
 * Second pass after scripts/fixEpisodeDurations.js:
 * corrects the `video_duration` copy stored on every watch-history row.
 *
 * Collections (names taken from the mongoose models):
 *   duration -> WatchDurationHistoryStudio  (Continue Watching, partner badges)
 *   history  -> WatchHistoryStudio
 *
 * Source of the correct duration per episode (pick exactly one):
 *   --report=<path>[,<path>...]  report.csv file(s) (or run folders) from fixEpisodeDurations.js.
 *                                Uses the measured `actual_seconds` of rows with status
 *                                ok / mismatch / missing_in_db. Episodes that failed are skipped.
 *   --use-episodes-db            Use the current shoseriesepisodes.video_duration values
 *                                (only after the episode fix has been applied).
 *
 * Rows whose media_id is not in that source (movies, failed episodes, deleted videos)
 * are never touched. Only `video_duration` is changed - watched_duration and
 * updated_at are left as they are (native driver, no mongoose hooks).
 *
 * DRY-RUN IS THE DEFAULT. Nothing is written to the DB unless --apply is passed.
 *
 * Usage (run from the backend folder, MONGO_URI must be in backend/.env):
 *   node scripts/fixWatchHistoryDurations.js --report=scripts/output/duration-fix-<ts>/report.csv
 *   node scripts/fixWatchHistoryDurations.js --report=scripts/output/duration-fix-<ts> --target=duration --limit=1000
 *   node scripts/fixWatchHistoryDurations.js --use-episodes-db --apply
 *   node scripts/fixWatchHistoryDurations.js --report=... --target=history --from-id=<ObjectId> --apply
 *   node scripts/fixWatchHistoryDurations.js --rollback=<backupCollection>          # dry run
 *   node scripts/fixWatchHistoryDurations.js --rollback=<backupCollection> --apply  # restore
 *
 * Options:
 *   --apply                 Write changes to the DB (otherwise dry run)
 *   --report=PATHS          Comma-separated report.csv files or run folders
 *   --use-episodes-db       Read durations from shoseriesepisodes instead of a report
 *   --target=T              duration | history | both (default both)
 *   --from-id=<ObjectId>    Resume after this row _id (requires a single --target)
 *   --limit=N               Max rows scanned per target collection (0 = all, default 0)
 *   --tolerance=S           Allowed difference in seconds before "mismatch" (default 2)
 *   --chunk-size=N          Rows read per chunk (default 2000)
 *   --out-dir=PATH          Where reports are written (default scripts/output)
 *   --rollback=NAME         Restore old values from a backup collection created by --apply
 *
 * Output (per run, in <out-dir>/watch-duration-fix-<timestamp>/):
 *   changes.csv      one row per watch row that needs / got an update (ok rows are only counted)
 *   checkpoint.json  last processed _id per target (for --from-id resume)
 *   summary.json     config, counts, backup collection name
 *
 * In --apply mode the old values are saved to watch_duration_backup_<timestamp>
 * before each update batch, so the run can be rolled back with --rollback=<that name>.
 */

import dotenv from "dotenv";
import mongoose from "mongoose";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import WatchDurationHistoryStudio from "../models/WatchDurationHistoryStudio.js";
import WatchHistoryStudio from "../models/WatchHistoryStudio.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, "..", ".env") });

const { ObjectId } = mongoose.Types;

const EPISODES_COLLECTION = "shoseriesepisodes";
const TARGETS = {
  duration: WatchDurationHistoryStudio.collection.name,
  history: WatchHistoryStudio.collection.name,
};

// ---------------------------------------------------------------------------
// CLI arguments
// ---------------------------------------------------------------------------

const KNOWN_FLAGS = new Set([
  "apply",
  "report",
  "use-episodes-db",
  "target",
  "from-id",
  "limit",
  "tolerance",
  "chunk-size",
  "out-dir",
  "rollback",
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

const targetArg = typeof argv.target === "string" ? argv.target : "both";
if (!["duration", "history", "both"].includes(targetArg)) {
  throw new Error(`--target must be duration, history or both (got ${targetArg})`);
}

const CONFIG = {
  apply: argv.apply === true,
  reports:
    typeof argv.report === "string"
      ? argv.report
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : null,
  useEpisodesDb: argv["use-episodes-db"] === true,
  targets: targetArg === "both" ? ["duration", "history"] : [targetArg],
  fromId: typeof argv["from-id"] === "string" ? argv["from-id"] : null,
  limit: numArg("limit", 0),
  tolerance: numArg("tolerance", 2),
  chunkSize: numArg("chunk-size", 2000, { min: 1 }),
  outDir: typeof argv["out-dir"] === "string" ? path.resolve(argv["out-dir"]) : path.join(__dirname, "output"),
  rollback: typeof argv.rollback === "string" ? argv.rollback : null,
};

if (!CONFIG.rollback) {
  if (Boolean(CONFIG.reports) === CONFIG.useEpisodesDb) {
    throw new Error("Pass exactly one duration source: --report=<path> or --use-episodes-db");
  }
}
if (CONFIG.fromId) {
  if (!mongoose.isValidObjectId(CONFIG.fromId)) throw new Error(`--from-id is not a valid ObjectId: ${CONFIG.fromId}`);
  if (CONFIG.targets.length !== 1) throw new Error("--from-id needs a single --target (duration or history)");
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
// Helpers
// ---------------------------------------------------------------------------

/** Converts a stored value ("209", "209.4", "03:29", "00:03:29", 209) to seconds, or null if invalid. */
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

/** Minimal RFC 4180 CSV parser (handles quoted fields, escaped quotes and newlines in quotes). */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (c !== "\r") {
      field += c;
    }
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

const CSV_COLUMNS = [
  "collection",
  "_id",
  "media_id",
  "status",
  "old_video_duration",
  "new_video_duration",
  "watched_duration",
  "applied",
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

const hasField = (doc, key) => Object.prototype.hasOwnProperty.call(doc, key);

// ---------------------------------------------------------------------------
// Duration source
// ---------------------------------------------------------------------------

const TRUSTED_STATUSES = new Set(["ok", "mismatch", "missing_in_db"]);

/** Map<episodeId, "seconds as whole-number string"> from fixEpisodeDurations.js reports. */
function loadDurationsFromReports(paths) {
  const map = new Map();
  let conflicts = 0;

  for (const p of paths) {
    let file = path.resolve(p);
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "report.csv");
    if (!fs.existsSync(file)) throw new Error(`Report not found: ${file}`);

    const rows = parseCsv(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
    const header = rows.shift() || [];
    const idx = (name) => {
      const i = header.indexOf(name);
      if (i === -1) throw new Error(`Report ${file} has no "${name}" column - is it from fixEpisodeDurations.js?`);
      return i;
    };
    const iId = idx("_id");
    const iStatus = idx("status");
    const iActual = idx("actual_seconds");

    let used = 0;
    for (const r of rows) {
      if (r.length <= iActual) continue;
      if (!TRUSTED_STATUSES.has(r[iStatus])) continue;
      const seconds = parseFloat(r[iActual]);
      if (!Number.isFinite(seconds) || seconds <= 0) continue;
      if (!mongoose.isValidObjectId(r[iId])) continue;

      const value = String(Math.round(seconds));
      const prev = map.get(r[iId]);
      if (prev !== undefined && prev !== value) conflicts++;
      map.set(r[iId], value); // later reports win
      used++;
    }
    console.log(`Loaded ${used} durations from ${file}`);
  }
  if (conflicts) console.warn(`Warning: ${conflicts} episodes had different durations across reports (last one used)`);
  return map;
}

/** Map<episodeId, "seconds as whole-number string"> from the episodes collection. */
async function loadDurationsFromEpisodes(db) {
  const map = new Map();
  let invalid = 0;
  const cursor = db.collection(EPISODES_COLLECTION).find({}, { projection: { video_duration: 1 } });
  for await (const doc of cursor) {
    const seconds = parseStoredDuration(doc.video_duration);
    if (seconds === null) {
      invalid++;
      continue;
    }
    map.set(String(doc._id), String(Math.round(seconds)));
  }
  console.log(`Loaded ${map.size} durations from ${EPISODES_COLLECTION} (${invalid} episodes without a valid duration skipped)`);
  return map;
}

// ---------------------------------------------------------------------------
// Apply updates (only with --apply)
// ---------------------------------------------------------------------------

async function applyUpdates(col, backupCol, rows, runId) {
  const now = new Date();

  // 1) Backup old values first.
  await backupCol.insertMany(
    rows.map((r) => ({
      collection: col.collectionName,
      row_id: r._doc._id,
      media_id: r._doc.media_id,
      had_field: hasField(r._doc, "video_duration"),
      old_video_duration: r._doc.video_duration ?? null,
      new_video_duration: r.new_video_duration,
      run_id: runId,
      created_at: now,
    })),
    { ordered: true }
  );

  // 2) Update only if the row still holds the value we read (the player may update it meanwhile).
  //    Native driver -> no mongoose hooks, updated_at is left unchanged.
  const ops = rows.map((r) => {
    const filter = hasField(r._doc, "video_duration")
      ? { _id: r._doc._id, video_duration: r._doc.video_duration }
      : { _id: r._doc._id, video_duration: { $exists: false } };
    return { updateOne: { filter, update: { $set: { video_duration: r.new_video_duration } } } };
  });
  await col.bulkWrite(ops, { ordered: false });

  // 3) Verify by reading back.
  const current = await col
    .find({ _id: { $in: rows.map((r) => r._doc._id) } }, { projection: { video_duration: 1 } })
    .toArray();
  const byId = new Map(current.map((d) => [String(d._id), d.video_duration]));
  let applied = 0;
  for (const r of rows) {
    if (byId.get(r._id) === r.new_video_duration) {
      r.applied = "yes";
      applied++;
    } else {
      r.applied = "no";
      r.note = "not updated: row changed in DB during run";
    }
  }
  return applied;
}

// ---------------------------------------------------------------------------
// Main fix flow
// ---------------------------------------------------------------------------

async function processTarget(db, targetKey, durations, ctx) {
  const collectionName = TARGETS[targetKey];
  const col = db.collection(collectionName);

  let lastId = CONFIG.fromId ? new ObjectId(CONFIG.fromId) : null;
  const filter = () => (lastId ? { _id: { $gt: lastId } } : {});

  const totalMatching = await col.countDocuments(filter());
  const totalToScan = CONFIG.limit ? Math.min(CONFIG.limit, totalMatching) : totalMatching;
  console.log(`\n--- ${collectionName}: ${totalToScan} rows to scan ---`);

  const counts = { ok: 0, mismatch: 0, missing: 0, unknown_media: 0 };
  let scanned = 0;
  let needed = 0;
  let applied = 0;
  const startedAt = Date.now();

  while (!stopRequested) {
    const remaining = CONFIG.limit ? CONFIG.limit - scanned : CONFIG.chunkSize;
    if (remaining <= 0) break;

    const docs = await col
      .find(filter(), { projection: { media_id: 1, video_duration: 1, watched_duration: 1 } })
      .sort({ _id: 1 })
      .limit(Math.min(CONFIG.chunkSize, remaining))
      .toArray();
    if (!docs.length) break;

    const toUpdate = [];
    for (const doc of docs) {
      const correct = doc.media_id ? durations.get(String(doc.media_id)) : undefined;
      if (correct === undefined) {
        counts.unknown_media++;
        continue;
      }

      const stored = parseStoredDuration(doc.video_duration);
      let status;
      if (stored === null) status = "missing";
      else if (Math.abs(stored - Number(correct)) <= CONFIG.tolerance) status = "ok";
      else status = "mismatch";
      counts[status]++;

      if (status !== "ok") {
        toUpdate.push({
          collection: collectionName,
          _id: String(doc._id),
          media_id: String(doc.media_id),
          status,
          old_video_duration: doc.video_duration ?? "",
          new_video_duration: correct,
          watched_duration: doc.watched_duration ?? "",
          applied: CONFIG.apply ? "" : "dry-run",
          note: "",
          _doc: doc,
        });
      }
    }

    needed += toUpdate.length;
    if (CONFIG.apply && toUpdate.length) {
      applied += await applyUpdates(col, ctx.backupCol, toUpdate, ctx.runId);
    }
    for (const r of toUpdate) ctx.csv.write(csvLine(r));

    scanned += docs.length;
    lastId = docs[docs.length - 1]._id;
    ctx.checkpoint[targetKey] = { lastId: String(lastId), scanned, at: new Date() };
    writeJson(path.join(ctx.runDir, "checkpoint.json"), ctx.checkpoint);

    const secs = (Date.now() - startedAt) / 1000;
    console.log(
      `[${collectionName} ${scanned}/${totalToScan}] ok=${counts.ok} mismatch=${counts.mismatch} ` +
        `missing=${counts.missing} unknown_media=${counts.unknown_media} ` +
        `${CONFIG.apply ? `updated=${applied} ` : ""}| ${(scanned / secs).toFixed(0)}/s | lastId=${lastId}`
    );
  }

  return {
    collection: collectionName,
    scanned,
    counts,
    updatesNeeded: needed,
    updatesApplied: CONFIG.apply ? applied : 0,
    lastId: lastId ? String(lastId) : null,
  };
}

async function runFix(db, runDir, runId) {
  const durations = CONFIG.reports
    ? loadDurationsFromReports(CONFIG.reports)
    : await loadDurationsFromEpisodes(db);
  if (!durations.size) throw new Error("No trusted episode durations found - nothing to compare against");

  const backupName = `watch_duration_backup_${runId.replace(/[^0-9A-Za-z]/g, "_")}`;
  if (CONFIG.apply) console.log(`Backup collection: ${backupName}`);

  const changesPath = path.join(runDir, "changes.csv");
  const csv = fs.createWriteStream(changesPath, { encoding: "utf8" });
  csv.write("\uFEFF" + CSV_COLUMNS.join(",") + "\n"); // BOM so Excel reads UTF-8

  const ctx = { runDir, runId, csv, backupCol: db.collection(backupName), checkpoint: {} };
  const startedAt = Date.now();
  const results = [];

  for (const key of CONFIG.targets) {
    if (stopRequested) break;
    results.push(await processTarget(db, key, durations, ctx));
  }

  await new Promise((resolve) => csv.end(resolve));

  const totalNeeded = results.reduce((a, r) => a + r.updatesNeeded, 0);
  const summary = {
    mode: CONFIG.apply ? "APPLY" : "DRY-RUN",
    runId,
    source: CONFIG.reports ? { reports: CONFIG.reports } : { episodesCollection: EPISODES_COLLECTION },
    trustedEpisodeDurations: durations.size,
    config: { ...CONFIG },
    results,
    backupCollection: CONFIG.apply && totalNeeded ? backupName : null,
    stoppedEarly: stopRequested,
    durationSeconds: Math.round((Date.now() - startedAt) / 1000),
  };
  writeJson(path.join(runDir, "summary.json"), summary);

  console.log("\n========== SUMMARY ==========");
  console.log(`Mode: ${summary.mode}`);
  for (const r of results) {
    console.log(`\n${r.collection}`);
    console.log(`  scanned:        ${r.scanned}`);
    console.log(`  ok:             ${r.counts.ok}`);
    console.log(`  mismatch:       ${r.counts.mismatch}`);
    console.log(`  missing:        ${r.counts.missing}`);
    console.log(`  unknown_media:  ${r.counts.unknown_media} (not in source, untouched)`);
    console.log(`  updates needed: ${r.updatesNeeded}`);
    if (CONFIG.apply) console.log(`  updated:        ${r.updatesApplied}`);
  }
  if (CONFIG.apply && summary.backupCollection) {
    console.log(`\nBackup:        ${backupName}`);
    console.log(`Rollback with: node scripts/fixWatchHistoryDurations.js --rollback=${backupName} --apply`);
  } else if (!CONFIG.apply) {
    console.log("\nNo changes were written (dry run). Re-run with --apply to update the DB.");
  }
  console.log(`Changes:       ${changesPath}`);
  if (stopRequested) {
    const last = results[results.length - 1];
    if (last?.lastId) {
      const key = Object.keys(TARGETS).find((k) => TARGETS[k] === last.collection);
      console.log(`Resume with:   --target=${key} --from-id=${last.lastId}`);
    }
  }
}

// ---------------------------------------------------------------------------
// Rollback flow
// ---------------------------------------------------------------------------

async function runRollback(db, runDir) {
  const backupCol = db.collection(CONFIG.rollback);
  const total = await backupCol.countDocuments();
  if (!total) throw new Error(`Backup collection "${CONFIG.rollback}" is empty or does not exist`);
  console.log(`Backup entries: ${total}`);

  const allowed = new Set(Object.values(TARGETS));
  const stats = {};

  const processBatch = async (collectionName, batch) => {
    if (!allowed.has(collectionName)) throw new Error(`Backup refers to unexpected collection "${collectionName}"`);
    const col = db.collection(collectionName);
    const s = (stats[collectionName] ||= { restorable: 0, restored: 0, skipped: 0 });

    const current = await col
      .find({ _id: { $in: batch.map((b) => b.row_id) } }, { projection: { video_duration: 1 } })
      .toArray();
    const byId = new Map(current.map((d) => [String(d._id), d.video_duration]));

    // Only restore rows that still hold the value this script wrote.
    const eligible = batch.filter((b) => byId.get(String(b.row_id)) === b.new_video_duration);
    s.skipped += batch.length - eligible.length;
    s.restorable += eligible.length;

    if (CONFIG.apply && eligible.length) {
      const ops = eligible.map((b) => ({
        updateOne: {
          filter: { _id: b.row_id, video_duration: b.new_video_duration },
          update: b.had_field
            ? { $set: { video_duration: b.old_video_duration } }
            : { $unset: { video_duration: "" } },
        },
      }));
      const res = await col.bulkWrite(ops, { ordered: false });
      s.restored += res.modifiedCount;
    }
  };

  const batches = new Map();
  for await (const b of backupCol.find({}).sort({ _id: 1 })) {
    const list = batches.get(b.collection) || [];
    list.push(b);
    if (list.length >= 500) {
      await processBatch(b.collection, list);
      batches.set(b.collection, []);
    } else {
      batches.set(b.collection, list);
    }
  }
  for (const [name, list] of batches) if (list.length) await processBatch(name, list);

  const summary = { mode: CONFIG.apply ? "APPLY" : "DRY-RUN", backupCollection: CONFIG.rollback, total, stats };
  writeJson(path.join(runDir, "summary.json"), summary);

  console.log("\n========== ROLLBACK SUMMARY ==========");
  console.log(`Mode: ${summary.mode}`);
  for (const [name, s] of Object.entries(stats)) {
    console.log(`\n${name}`);
    console.log(`  restorable: ${s.restorable}`);
    console.log(`  skipped:    ${s.skipped} (value changed after the fix run)`);
    if (CONFIG.apply) console.log(`  restored:   ${s.restored}`);
  }
  if (!CONFIG.apply) console.log("\nNo changes were written (dry run). Re-run with --apply to restore.");
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

async function main() {
  if (!process.env.MONGO_URI) throw new Error("MONGO_URI is not set (expected in backend/.env)");

  const runId = new Date().toISOString().replace(/[:.]/g, "-");
  const runDir = path.join(CONFIG.outDir, `${CONFIG.rollback ? "watch-rollback" : "watch-duration-fix"}-${runId}`);
  fs.mkdirSync(runDir, { recursive: true });

  await mongoose.connect(process.env.MONGO_URI);
  const db = mongoose.connection.db;

  console.log("=======================================");
  console.log(`Mode:     ${CONFIG.apply ? "APPLY (DB WILL BE UPDATED)" : "DRY-RUN (no DB writes)"}`);
  console.log(`Task:     ${CONFIG.rollback ? `rollback from ${CONFIG.rollback}` : "fix watch-history video_duration"}`);
  console.log(`Database: ${maskUri(process.env.MONGO_URI).split("?")[0]} -> ${db.databaseName}`);
  if (!CONFIG.rollback) console.log(`Targets:  ${CONFIG.targets.map((k) => TARGETS[k]).join(", ")}`);
  console.log(`Output:   ${runDir}`);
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
