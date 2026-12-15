// new file. One-off data step for the shared database (D1/D2). Written, NOT run.
//
//   node scripts/migrateLegacyData.js                    dry run: counts and missing indexes only
//   node scripts/migrateLegacyData.js --commit           also copies new-site docs into the D2 collections
//   node scripts/migrateLegacyData.js --indexes          also creates missing indexes for every model
//
// What it does (never deletes, never updates a source document, never drops an index):
//  1. D2: /server stored its bookmarks in `bookmarks` and its leads in `leads`, the same collections the
//     old site uses. New-site docs are recognised by shape (bookmarks: userId + itemType; leads: a
//     `type` from the /server enum, which old leads never have) and copied by _id into
//     `learner_bookmarks` / `site_leads` with $setOnInsert, so re-running is a no-op. The originals stay
//     where they are; remove them by hand once /server reads the new collections (FOLLOW-UPS).
//  2. Indexes: compares each model's schema indexes with the collection and, with --indexes, runs
//     Model.createIndexes() (adds missing ones only; unlike syncIndexes it never drops).
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import mongoose from "mongoose";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const commit = process.argv.includes("--commit");
const withIndexes = process.argv.includes("--indexes");

export const D2_COPIES = [
  { from: "bookmarks", to: "learner_bookmarks", filter: { userId: { $exists: true }, itemType: { $exists: true } } },
  { from: "leads", to: "site_leads", filter: { type: { $in: ["b2b_school", "course_finder", "callback", "newsletter"] } } },
];

// MongoDB stores every text index as { _fts: "text", _ftsx: 1 }, so compare text indexes by that shape.
const keyOf = (key) => (Object.values(key).includes("text") || "_fts" in key ? "text" : JSON.stringify(key));

async function copyCollection(db, { from, to, filter }) {
  const source = db.collection(from);
  const target = db.collection(to);
  const candidates = await source.countDocuments(filter);
  let copied = 0;
  if (commit && candidates) {
    let batch = [];
    const flush = async () => {
      if (!batch.length) return;
      const result = await target.bulkWrite(batch, { ordered: false });
      copied += result.upsertedCount;
      batch = [];
    };
    for await (const doc of source.find(filter)) {
      batch.push({ updateOne: { filter: { _id: doc._id }, update: { $setOnInsert: doc }, upsert: true } });
      if (batch.length >= 500) await flush();
    }
    await flush();
  }
  console.log(`[D2] ${from} -> ${to}: ${candidates} new-site docs${commit ? `, ${copied} copied (rest already present)` : ""}`);
}

async function loadModels() {
  const dir = path.join(__dirname, "../models");
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".js")).sort()) {
    await import(pathToFileURL(path.join(dir, file)).href);
  }
}

async function reportIndexes(db) {
  const existingCollections = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
  for (const name of mongoose.modelNames().sort()) {
    const model = mongoose.model(name);
    const collection = model.collection.collectionName;
    const have = existingCollections.has(collection)
      ? new Set((await db.collection(collection).indexes()).map((ix) => keyOf(ix.key)))
      : new Set();
    const missing = model.schema.indexes().filter(([key]) => !have.has(keyOf(key)));
    if (!missing.length) continue;
    console.log(`[indexes] ${name} (${collection}): missing ${missing.map(([key]) => keyOf(key)).join(", ")}`);
    if (withIndexes) {
      try {
        await model.createIndexes();
        console.log(`[indexes] ${name}: created`);
      } catch (error) {
        // A unique index can fail on existing duplicates; report and carry on with the other models.
        console.error(`[indexes] ${name}: FAILED (${error.codeName || error.message})`);
        process.exitCode = 1;
      }
    }
  }
}

const main = async () => {
  const uri = process.env.MONGO_URI;
  if (!uri) throw new Error("MONGO_URI is not set");
  await mongoose.connect(uri, { autoIndex: false, autoCreate: false });
  const db = mongoose.connection.db;
  for (const step of D2_COPIES) await copyCollection(db, step);
  await loadModels();
  await reportIndexes(db);
  if (!commit) console.log("Dry run for data. Re-run with --commit to copy.");
  if (!withIndexes) console.log("Indexes not created. Re-run with --indexes to create the missing ones.");
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main()
    .catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
}
