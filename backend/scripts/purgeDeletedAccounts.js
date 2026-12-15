// DPDP erasure, second step: for accounts soft-deleted by POST /api/user/delete-account whose
// deletion.purge_after has passed, delete the learner rows keyed to them (user_id / userId) and mark
// deletion.purged_at. The anonymised users row stays as a tombstone. Payment and invoice rows are KEPT:
// tax law (GST, 8 years) requires them; they hold no learning data.
//   node scripts/purgeDeletedAccounts.js            dry run: counts only
//   node scripts/purgeDeletedAccounts.js --commit   delete
// Safety: prints the target DB first and refuses a non-local MONGO_URI unless PURGE_ALLOW_REMOTE=true
// (set only by an operator running the scheduled production job).
import "../lib/loadEnv.js";
import mongoose from "mongoose";
import { assertLocalMongo, describeMongoUri } from "../lib/localDb.js";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// Register every model so each collection keyed to a user is covered.
const modelsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "models");
for (const file of fs.readdirSync(modelsDir).filter((f) => f.endsWith(".js"))) {
  await import(pathToFileURL(path.join(modelsDir, file)).href);
}

const commit = process.argv.includes("--commit");
const KEEP = /payment|invoice|order|transaction|subscription/i;
const SKIP = new Set(["User", "users", "SiteUser"]);

const uri = process.env.MONGO_URI;
if (process.env.PURGE_ALLOW_REMOTE === "true") {
  const { dbName, hosts } = describeMongoUri(uri);
  console.log(`[purge] target database "${dbName}" on ${hosts.join(", ")} (remote allowed by PURGE_ALLOW_REMOTE)`);
} else {
  assertLocalMongo(uri, { label: "purge" });
}

await mongoose.connect(uri);
const due = await mongoose.connection
  .collection("users")
  .find({ "deletion.purge_after": { $lte: new Date() }, "deletion.purged_at": null }, { projection: { _id: 1 } })
  .toArray();
console.log(`[purge] ${due.length} account(s) due${commit ? "" : " (dry run)"}`);

for (const { _id } of due) {
  let rows = 0;
  for (const model of Object.values(mongoose.models)) {
    if (SKIP.has(model.modelName) || KEEP.test(model.modelName) || KEEP.test(model.collection.collectionName)) continue;
    const key = model.schema.path("user_id") ? "user_id" : model.schema.path("userId") ? "userId" : null;
    if (!key) continue;
    const filter = { [key]: { $in: [_id, String(_id)] } };
    rows += commit ? (await model.collection.deleteMany(filter)).deletedCount : await model.collection.countDocuments(filter);
  }
  if (commit) await mongoose.connection.collection("users").updateOne({ _id }, { $set: { "deletion.purged_at": new Date() } });
  console.log(`[purge] ${_id}: ${rows} row(s) ${commit ? "deleted" : "would be deleted"}`);
}
await mongoose.disconnect();
