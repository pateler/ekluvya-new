// READ-ONLY look at how the OLD data stores parents, teachers, students, links and results (parent/teacher API).
// Prints counts, field NAMES (union over up to 200 sampled documents) and small enum value counts (role, link_type,
// status). Never prints a document, an id, a name, a phone or any other value. No writes, no index builds.
//   node scripts/portalProbe.js
import "../lib/loadEnv.js";
import mongoose from "mongoose";
import { mongoConnectOptions, mongoTarget } from "../lib/safety.js";

const COLLECTIONS = ["users", "roles", "roles_user", "profiles", "student_links", "student_link_codes", "examresults", "ratings", "watchdurationhistorystudios", "watchhistorystudios", "classes", "schools"];
const ENUMS = { users: ["role", "user_type", "class", "section"], student_links: ["link_type", "status", "source"], student_link_codes: ["link_type", "status"] };
const SAFE_ENUM_VALUE = /^[a-z_ -]{1,24}$|^\d{1,2}$|^[A-Z]$/i; // role names, class numbers, section letters only

async function main() {
  const { dbName, local } = mongoTarget();
  console.log(`database: ${dbName} (${local ? "local" : "remote"}) — read-only probe`);
  await mongoose.connect(process.env.MONGO_URI, { ...mongoConnectOptions(), autoIndex: false, autoCreate: false });
  const db = mongoose.connection.db;
  console.log(`server reports database: ${db.databaseName}`);
  const names = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
  for (const name of COLLECTIONS) {
    if (!names.has(name)) {
      console.log(`\n${name}: (no collection)`);
      continue;
    }
    const col = db.collection(name);
    const count = await col.estimatedDocumentCount();
    const docs = await col.aggregate([{ $sample: { size: 200 } }]).toArray();
    const fields = new Map();
    for (const d of docs) for (const k of Object.keys(d)) fields.set(k, (fields.get(k) ?? 0) + 1);
    console.log(`\n${name}: ${count} documents; fields over ${docs.length} sampled: ${[...fields].map(([k, n]) => `${k}(${n})`).join(", ")}`);
    for (const field of ENUMS[name] ?? []) {
      const rows = await col.aggregate([{ $group: { _id: `$${field}`, n: { $sum: 1 } } }, { $sort: { n: -1 } }, { $limit: 15 }]).toArray();
      const shown = rows.map((r) => `${r._id === null || r._id === undefined ? "(missing)" : SAFE_ENUM_VALUE.test(String(r._id)) ? String(r._id) : "(other)"}=${r.n}`);
      console.log(`  ${field}: ${shown.join(", ")}`);
    }
  }
  // Linking questions, answered with counts only.
  const users = db.collection("users");
  const has = async (f) => users.countDocuments({ [f]: { $exists: true, $nin: [null, ""] } });
  console.log("\nusers with a value in: " + (await Promise.all(["school_code", "class", "section", "parent_id", "parentId", "teacher_id", "school_id"].map(async (f) => `${f}=${await has(f)}`))).join(", "));
  // roles_user -> roles.slug (role names only), counted.
  const roleRows = await users.aggregate([
    { $project: { r: { $cond: [{ $isArray: "$roles_user" }, "$roles_user", ["$roles_user"]] } } }, { $unwind: "$r" },
    { $lookup: { from: "roles", localField: "r", foreignField: "_id", as: "role" } },
    { $group: { _id: { $ifNull: [{ $first: "$role.slug" }, { $type: "$r" }] }, n: { $sum: 1 } } }, { $sort: { n: -1 } },
  ]).toArray();
  console.log("users.roles_user -> roles.slug: " + roleRows.map((r) => `${SAFE_ENUM_VALUE.test(String(r._id)) ? r._id : "(other)"}=${r.n}`).join(", "));
  console.log(`users with assignedClasses: ${await has("assignedClasses")}`);
  if (names.has("student_links")) {
    const links = db.collection("student_links");
    console.log(`student_links teacher rows with class/section: ${await links.countDocuments({ link_type: "teacher", class: { $exists: true } })}/${await links.countDocuments({ link_type: "teacher" })}`);
  }
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(`probe failed: ${err.name}${err.code ? ` (${err.code})` : ""}`);
  process.exitCode = 1;
});
