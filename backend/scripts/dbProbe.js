// Read-only look at the configured database: collection names, document counts and the FIELD NAMES the
// ported models rely on. Never prints a document value (privacy: staging holds real users).
//   npm run db:probe
import "../lib/loadEnv.js";
import mongoose from "mongoose";
import { mongoConnectOptions, mongoTarget } from "../lib/safety.js";

// Old collections and the fields the old/ported code reads from them.
const EXPECT = {
  users: ["phone", "is_active", "is_archived"], // role is usually absent (= student); old roles live in roles_user
  profiles: ["user_id", "first_name", "is_default_profile"],
  classes: ["title", "course_ids", "is_active", "is_archived"],
  subjects: ["title", "course_ids", "class_ids"],
  chapters: ["title", "course_ids", "class_ids", "subject_ids"],
  courses: ["title", "streamcollection_ids", "is_active"],
  streamcollections: ["title", "order", "is_active"],
  studios: ["name"],
  masterdetails: ["chapter", "channels", "sho_type", "is_published", "is_active"],
  shoseriesepisodes: ["master_details_id", "title", "video_duration", "episode_index", "is_published"],
  shomovies: [],
  ratings: [],
  subscriptions: ["name", "prices", "status", "category"],
  usersubscriptiontransctions: [],
  usersubscriptiontransactions: [],
  watchhistorystudios: [],
  watchdurationhistorystudios: [],
  userdevices: ["user_id", "access_token"],
};

async function main() {
  const { dbName, srv, local } = mongoTarget();
  console.log(`database: ${dbName} (${local ? "local" : srv ? "remote cluster" : "remote"})`);
  await mongoose.connect(process.env.MONGO_URI, { ...mongoConnectOptions(), autoIndex: false, autoCreate: false });
  const db = mongoose.connection.db;
  console.log(`connected database name reported by server: ${db.databaseName}`);
  const names = (await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name).sort();
  console.log(`collections: ${names.length}`);
  for (const name of names) {
    const n = await db.collection(name).estimatedDocumentCount();
    console.log(`  ${name}: ${n}`);
  }
  console.log("expected fields on old collections (present/missing, from one sample document):");
  for (const [name, fields] of Object.entries(EXPECT)) {
    if (!names.includes(name)) {
      console.log(`  ${name}: COLLECTION MISSING`);
      continue;
    }
    const sample = await db.collection(name).findOne({}, { projection: Object.fromEntries(fields.map((f) => [f, 1])) });
    if (!sample) {
      console.log(`  ${name}: empty`);
      continue;
    }
    const missing = fields.filter((f) => !(f in sample));
    console.log(`  ${name}: ${missing.length ? `missing ${missing.join(", ")}` : "ok"}`);
  }
  await mongoose.disconnect();
}

main().catch((err) => {
  // Driver messages can contain the host; print only the error class and code.
  console.error(`probe failed: ${err.name}${err.code ? ` (${err.code})` : ""}`);
  process.exitCode = 1;
});
