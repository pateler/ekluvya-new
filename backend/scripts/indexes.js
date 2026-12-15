// Indexes for the NEW feature collections only (progress, quick checks, notes, doubts, flashcards, ...).
// The old site's collections are never touched: no index of any kind is planned or applied on them.
//
//   npm run indexes:plan    prints the createIndex commands (offline: no database connection)
//   npm run indexes:apply   connects, asks you to type the database name, then creates them
//
// Mongoose does not build indexes at boot on a shared database (lib/safety.js), so this is the only way
// they get created there.
import "../lib/loadEnv.js";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import mongoose from "mongoose";
import { mongoConnectOptions, mongoTarget } from "../lib/safety.js";

// Collections owned by the old site (resolved from the old backend's models). Lower-cased.
export const OLD_COLLECTIONS = new Set(
  "admin_users,assessments,bookmarks,channels,chapters,classes,coupons,couponusage,couponusages,courses,defaultavatars,emailnotifications,emailtemplate,emailtemplates,examresults,homepage_configs,homepage_responses,leads,masterdetails,otps,paymentorders,payments,profiles,ratings,shomovies,shoseriesepisodes,shoseriesseasons,streamcollections,student_link_codes,student_links,studios,subjects,subscription,subscriptions,usercoupon,usercoupons,userdevices,userpaymenttransction,userpaymenttransctions,userplanpayments,users,usersubscriptiontransactions,usersubscriptiontransctions,watchhistorystudio,watchhistorystudios,watchdurationhistorystudios,roles".split(","),
);

// MIGRATION-NOTE (audit phase 4): the staff (teacher/parent) username must be unique. `users` is an old
// collection, so this index is PRINTED by indexes:plan for the owner to review and run by hand; indexes:apply
// never creates it. Partial (only accounts with a staff passwordHash) so existing B2B usernames are untouched;
// usernames are stored lower-case, and the code also checks uniqueness case-insensitively.
export const STAFF_USERNAME_INDEX = {
  collection: "users",
  keys: { username: 1 },
  options: { name: "staff_username_unique", unique: true, partialFilterExpression: { passwordHash: { $exists: true } } },
};

async function loadModels() {
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "models");
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".js"))) {
    await import(pathToFileURL(path.join(dir, file)).href);
  }
}

/** [{ collection, keys, options }] for every model whose collection is not an old one. */
export function plannedIndexes(models = mongoose.models) {
  const seen = new Set();
  const out = [];
  for (const model of Object.values(models)) {
    const collection = model.collection.collectionName;
    if (OLD_COLLECTIONS.has(collection.toLowerCase())) continue;
    for (const [keys, options = {}] of model.schema.indexes()) {
      const id = `${collection}:${JSON.stringify(keys)}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const { background: _bg, ...opts } = options;
      out.push({ collection, keys, options: opts });
    }
  }
  return out.sort((a, b) => a.collection.localeCompare(b.collection));
}

async function main() {
  const mode = process.argv[2];
  if (!["plan", "apply"].includes(mode)) throw new Error("usage: node scripts/indexes.js plan|apply");
  await loadModels();
  const plan = plannedIndexes();
  for (const { collection, keys, options } of plan) {
    console.log(`db.getCollection(${JSON.stringify(collection)}).createIndex(${JSON.stringify(keys)}, ${JSON.stringify(options)})`);
  }
  console.log(`// ${plan.length} indexes on ${new Set(plan.map((p) => p.collection)).size} new collections; old collections skipped.`);
  const s = STAFF_USERNAME_INDEX;
  console.log("// Owner review, old collection, NOT created by indexes:apply (run by hand once approved):");
  console.log(`// db.getCollection(${JSON.stringify(s.collection)}).createIndex(${JSON.stringify(s.keys)}, ${JSON.stringify(s.options)})`);
  if (mode === "plan") return;

  const { dbName } = mongoTarget();
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const typed = (await rl.question(`Type the database name to create these indexes in "${dbName}": `)).trim();
  rl.close();
  if (typed !== dbName) throw new Error("Database name did not match; nothing was changed.");
  await mongoose.connect(process.env.MONGO_URI, { ...mongoConnectOptions(), autoIndex: false, autoCreate: false });
  for (const { collection, keys, options } of plan) {
    try {
      await mongoose.connection.db.collection(collection).createIndex(keys, options);
      console.log(`ok   ${collection} ${JSON.stringify(keys)}`);
    } catch (err) {
      console.log(`fail ${collection} ${JSON.stringify(keys)}: ${err.message}`);
    }
  }
  await mongoose.disconnect();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
