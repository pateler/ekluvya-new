/**
 * Role migration for role-based login (see lib/roles.js and docs/role-based-access-plan.md).
 *
 * 1. Gives every user without a role one:
 *      school_admin  users whose Studio roles_user holds the "schooladmin" role
 *      student       everyone else
 *    Users that already have a valid role are left alone. Users with an unknown
 *    role value are reported, never changed. roles_user / role_users (Studio) are
 *    only read, never written.
 * 2. Creates the indexes the new code relies on:
 *      users:              {role}, unique {phone, role}, unique {email, role},
 *                          unique {username} (skipped while usernames are duplicated)
 *      student_links:      as declared in models/StudentLink.js
 *      student_link_codes: as declared in models/StudentLinkCode.js
 *    Index names are MongoDB's defaults, the same ones Mongoose would generate.
 *    The unique indexes only cover non-empty strings, so users without a phone,
 *    email or username are not affected.
 *
 * DRY-RUN IS THE DEFAULT. Nothing is written to the DB unless --apply is passed.
 * --apply refuses to run while two users of the same role share a phone or an
 * email (see duplicates.csv): fix those first. Running it again changes nothing.
 *
 * Usage (run from the backend folder, MONGO_URI must be in backend/.env):
 *   node scripts/migrateUserRoles.js                          # dry run, reports only
 *   node scripts/migrateUserRoles.js --apply                  # set roles + create indexes
 *   node scripts/migrateUserRoles.js --apply --skip-indexes   # set roles only
 *   node scripts/migrateUserRoles.js --rollback=<backupCollection>          # dry run
 *   node scripts/migrateUserRoles.js --rollback=<backupCollection> --apply  # undo roles
 *
 * Options:
 *   --apply            Write changes to the DB (otherwise dry run)
 *   --skip-indexes     Do not create indexes
 *   --out-dir=PATH     Where reports are written (default scripts/output)
 *   --rollback=NAME    Remove the roles a previous --apply set, using its backup collection
 *
 * Output (per run, in <out-dir>/role-migration-<timestamp>/; scripts/output is gitignored):
 *   summary.json     config, counts, index results, backup collection name
 *   duplicates.csv   users sharing a phone / email / username within one role (contains PII)
 *   review.csv       Studio staff accounts (non-schooladmin roles_user / role_users) and
 *                    users with an unknown role value, for a manual decision
 *   classes.csv      distinct class / section values per school_code with student counts
 *
 * In --apply mode every user that gets a role is first recorded in
 * user_role_migration_backup_<timestamp>, so --rollback=<that name> can undo it.
 */

import dotenv from "dotenv";
import mongoose from "mongoose";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ROLE, ROLES } from "../lib/roles.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, "..", ".env") });

const USERS = "users";
const ROLES_COLLECTION = "roles";
const STUDIO_ROLE_USERS = "role_users";
const LINKS = "student_links";
const LINK_CODES = "student_link_codes";
const SCHOOL_ADMIN_SLUG = "schooladmin";
const BATCH_SIZE = 500;

// ---------------------------------------------------------------------------
// CLI arguments
// ---------------------------------------------------------------------------

const KNOWN_FLAGS = new Set(["apply", "skip-indexes", "out-dir", "rollback"]);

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

const CONFIG = {
  apply: argv.apply === true,
  skipIndexes: argv["skip-indexes"] === true,
  outDir:
    typeof argv["out-dir"] === "string"
      ? path.resolve(argv["out-dir"])
      : path.join(__dirname, "output"),
  rollback: typeof argv.rollback === "string" ? argv.rollback : null,
};

if (CONFIG.rollback && !/^user_role_migration_backup_[\w-]+$/.test(CONFIG.rollback)) {
  throw new Error(
    `--rollback must name a user_role_migration_backup_<timestamp> collection (got ${CONFIG.rollback})`,
  );
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

let stopRequested = false;
process.on("SIGINT", () => {
  if (stopRequested) process.exit(130);
  stopRequested = true;
  console.log("\nStop requested: finishing the current batch, then exiting (Ctrl+C again to force).");
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function csvCell(value) {
  const s = value === null || value === undefined ? "" : String(value);
  // Leading = + - @ would run as a formula when the file is opened in a spreadsheet.
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function writeCsv(file, columns, rows) {
  const lines = [columns.join(",")];
  for (const row of rows) lines.push(columns.map((c) => csvCell(row[c])).join(","));
  fs.writeFileSync(file, lines.join("\n") + "\n");
}

function writeJson(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
}

function maskUri(uri) {
  return String(uri).replace(/\/\/([^@/]+)@/, "//***@");
}

const isNonEmptyString = (value) => typeof value === "string" && value !== "";
const isMissingRole = (value) => value === undefined || value === null || value === "";

// ---------------------------------------------------------------------------
// Analysis (read only)
// ---------------------------------------------------------------------------

async function loadRoleInfo(db) {
  const roles = await db
    .collection(ROLES_COLLECTION)
    .find({}, { projection: { slug: 1, role_name: 1 } })
    .toArray();
  const slugById = new Map(roles.map((r) => [String(r._id), r.slug || r.role_name || ""]));
  const schoolAdmin = roles.find((r) => r.slug === SCHOOL_ADMIN_SLUG);

  // Studio's separate user -> role mapping, only used for the review list.
  const studioMappings = await db
    .collection(STUDIO_ROLE_USERS)
    .find({ status: { $ne: 0 } }, { projection: { user_id: 1, role_id: 1 } })
    .toArray();
  const studioRolesByUser = new Map();
  for (const m of studioMappings) {
    const key = String(m.user_id);
    const list = studioRolesByUser.get(key) || [];
    list.push(slugById.get(String(m.role_id)) || String(m.role_id));
    studioRolesByUser.set(key, list);
  }

  return {
    slugById,
    schoolAdminRoleId: schoolAdmin ? String(schoolAdmin._id) : null,
    studioRolesByUser,
  };
}

// The role a user ends up with after this migration, and why.
function plannedRole(user, roleInfo) {
  if (!isMissingRole(user.role)) {
    return ROLES.includes(user.role)
      ? { role: user.role, action: "keep" }
      : { role: null, action: "invalid" };
  }
  const rolesUser = Array.isArray(user.roles_user) ? user.roles_user : [];
  const isSchoolAdmin =
    roleInfo.schoolAdminRoleId &&
    rolesUser.some((r) => String(r?.role_id) === roleInfo.schoolAdminRoleId);
  return { role: isSchoolAdmin ? ROLE.SCHOOL_ADMIN : ROLE.STUDENT, action: "set" };
}

async function analyse(db, roleInfo) {
  const counts = {
    users: 0,
    keep: 0,
    invalid: 0,
    set: { [ROLE.STUDENT]: 0, [ROLE.SCHOOL_ADMIN]: 0 },
    finalRoles: {},
  };
  const toSet = []; // { _id, previous, role }
  const review = [];
  const byPhone = new Map(); // "role|phone" -> [ids]
  const byEmail = new Map();
  const byEmailLower = new Map();
  const byUsername = new Map(); // username -> [ids] (unique across roles)
  const classes = new Map(); // "school|class|section" -> count

  const push = (map, key, id) => {
    const list = map.get(key) || [];
    list.push(id);
    map.set(key, list);
  };

  const cursor = db.collection(USERS).find(
    {},
    {
      projection: {
        role: 1,
        roles_user: 1,
        phone: 1,
        email: 1,
        username: 1,
        user_type: 1,
        school_code: 1,
        class: 1,
        section: 1,
      },
    },
  );

  for await (const user of cursor) {
    counts.users += 1;
    const id = String(user._id);
    const plan = plannedRole(user, roleInfo);

    if (plan.action === "keep") counts.keep += 1;
    if (plan.action === "invalid") counts.invalid += 1;
    if (plan.action === "set") {
      counts.set[plan.role] += 1;
      toSet.push({ _id: user._id, previous: user.role ?? null, role: plan.role });
    }
    const finalRole = plan.role || `invalid:${user.role}`;
    counts.finalRoles[finalRole] = (counts.finalRoles[finalRole] || 0) + 1;

    // Studio staff and unknown roles need a human decision.
    const studioSlugs = new Set(
      (Array.isArray(user.roles_user) ? user.roles_user : [])
        .map((r) => roleInfo.slugById.get(String(r?.role_id)) || String(r?.role_id || ""))
        .concat(roleInfo.studioRolesByUser.get(id) || [])
        .filter((slug) => slug && slug !== SCHOOL_ADMIN_SLUG),
    );
    if (plan.action === "invalid" || studioSlugs.size) {
      review.push({
        user_id: id,
        reason: plan.action === "invalid" ? "unknown role value" : "Studio staff role",
        current_role: user.role ?? "",
        planned_role: plan.role || "(unchanged)",
        studio_roles: [...studioSlugs].join(" "),
        user_type: user.user_type ?? "",
      });
    }

    // Duplicate checks mirror the unique indexes: non-empty strings, per final role
    // (an unknown role value is still a string, so the index covers those users too).
    const indexRole = plan.role || (isNonEmptyString(user.role) ? user.role : null);
    if (indexRole) {
      if (isNonEmptyString(user.phone)) push(byPhone, `${indexRole}|${user.phone}`, id);
      if (isNonEmptyString(user.email)) {
        push(byEmail, `${indexRole}|${user.email}`, id);
        push(byEmailLower, `${indexRole}|${user.email.toLowerCase()}`, id);
      }
    }
    if (isNonEmptyString(user.username)) push(byUsername, user.username, id);

    if (plan.role === ROLE.STUDENT && (user.school_code || user.class || user.section)) {
      const key = [user.school_code ?? "", user.class ?? "", user.section ?? ""].join("|");
      classes.set(key, (classes.get(key) || 0) + 1);
    }
  }

  const duplicates = [];
  const collect = (map, field, severity) => {
    for (const [key, ids] of map) {
      if (ids.length < 2) continue;
      const [role, value] = field === "username" ? ["(any)", key] : [key.slice(0, key.indexOf("|")), key.slice(key.indexOf("|") + 1)];
      for (const id of ids) duplicates.push({ field, severity, role, value, user_id: id, group_size: ids.length });
    }
  };
  collect(byPhone, "phone", "blocking");
  collect(byEmail, "email", "blocking");
  collect(byUsername, "username", "skips username index");
  // Same email apart from upper/lower case: allowed by the index, but a likely duplicate account.
  for (const [key, ids] of byEmailLower) {
    if (ids.length < 2) continue;
    const exactGroups = new Set(ids.map((id) => [...byEmail].find(([, list]) => list.includes(id))?.[0]));
    if (exactGroups.size < 2) continue;
    for (const id of ids) {
      duplicates.push({
        field: "email (case only)",
        severity: "warning",
        role: key.slice(0, key.indexOf("|")),
        value: key.slice(key.indexOf("|") + 1),
        user_id: id,
        group_size: ids.length,
      });
    }
  }

  const classRows = [...classes]
    .map(([key, students]) => {
      const [school_code, cls, section] = key.split("|");
      return { school_code, class: cls, section, students };
    })
    .sort((a, b) =>
      `${a.school_code}|${a.class}|${a.section}`.localeCompare(`${b.school_code}|${b.class}|${b.section}`),
    );

  const groups = (map) => [...map.values()].filter((ids) => ids.length > 1).length;
  return {
    counts,
    toSet,
    review,
    duplicates,
    classRows,
    duplicateGroups: {
      phone: groups(byPhone),
      email: groups(byEmail),
      username: groups(byUsername),
    },
  };
}

// ---------------------------------------------------------------------------
// Apply
// ---------------------------------------------------------------------------

async function setRoles(db, toSet, backupName) {
  const users = db.collection(USERS);
  const backup = db.collection(backupName);
  let modified = 0;

  for (let i = 0; i < toSet.length; i += BATCH_SIZE) {
    if (stopRequested) break;
    const batch = toSet.slice(i, i + BATCH_SIZE);
    const now = new Date();

    // Backup first, so every user that may be changed can be rolled back.
    await backup.bulkWrite(
      batch.map((u) => ({
        updateOne: {
          filter: { _id: u._id },
          update: { $setOnInsert: { previous_role: u.previous, new_role: u.role, migrated_at: now } },
          upsert: true,
        },
      })),
      { ordered: false },
    );

    // Only users that still have no role: a role set meanwhile is never overwritten.
    const result = await users.bulkWrite(
      batch.map((u) => ({
        updateOne: {
          filter: { _id: u._id, role: { $in: [null, ""] } },
          update: { $set: { role: u.role } },
        },
      })),
      { ordered: false },
    );
    modified += result.modifiedCount;
    console.log(`  roles set: ${Math.min(i + BATCH_SIZE, toSet.length)}/${toSet.length}`);
  }
  return modified;
}

const nonEmpty = { $gt: "" }; // matches non-empty strings only

const INDEXES = [
  { collection: USERS, key: { role: 1 }, options: {} },
  {
    collection: USERS,
    key: { phone: 1, role: 1 },
    options: { unique: true, partialFilterExpression: { phone: nonEmpty, role: nonEmpty } },
  },
  {
    collection: USERS,
    key: { email: 1, role: 1 },
    options: { unique: true, partialFilterExpression: { email: nonEmpty, role: nonEmpty } },
  },
  {
    collection: USERS,
    key: { username: 1 },
    options: { unique: true, partialFilterExpression: { username: nonEmpty } },
    // Name differs from the existing non-unique username_1 index on purpose.
    name: "username_unique",
    requiresUniqueUsernames: true,
  },
  // models/StudentLink.js
  { collection: LINKS, key: { student_id: 1, linked_user_id: 1, link_type: 1 }, options: { unique: true } },
  { collection: LINKS, key: { linked_user_id: 1, link_type: 1, status: 1 }, options: {} },
  { collection: LINKS, key: { student_id: 1, link_type: 1, status: 1 }, options: {} },
  { collection: LINKS, key: { school_code: 1, class: 1, section: 1 }, options: {} },
  // models/StudentLinkCode.js
  { collection: LINK_CODES, key: { code_hash: 1 }, options: { unique: true } },
  { collection: LINK_CODES, key: { student_id: 1 }, options: {} },
  { collection: LINK_CODES, key: { expires_at: 1 }, options: { expireAfterSeconds: 0 } },
];

async function createIndexes(db, { usernamesUnique }) {
  const results = [];
  for (const spec of INDEXES) {
    const label = `${spec.collection} ${JSON.stringify(spec.key)}`;
    if (spec.requiresUniqueUsernames && !usernamesUnique) {
      results.push({ index: label, status: "skipped", reason: "duplicate usernames (see duplicates.csv)" });
      console.log(`  skipped  ${label} (duplicate usernames)`);
      continue;
    }
    try {
      const options = { ...spec.options, ...(spec.name ? { name: spec.name } : {}) };
      const name = await db.collection(spec.collection).createIndex(spec.key, options);
      results.push({ index: label, status: "ok", name });
      console.log(`  ok       ${label} -> ${name}`);
    } catch (error) {
      results.push({ index: label, status: "failed", error: error.message });
      console.log(`  FAILED   ${label}: ${error.message}`);
    }
  }
  return results;
}

// ---------------------------------------------------------------------------
// Runs
// ---------------------------------------------------------------------------

async function runMigration(db, runDir, runId) {
  const roleInfo = await loadRoleInfo(db);
  if (!roleInfo.schoolAdminRoleId) {
    console.log(`Note: no "${SCHOOL_ADMIN_SLUG}" role in ${ROLES_COLLECTION}; every user without a role becomes a student.`);
  }

  console.log("\nAnalysing users...");
  const analysis = await analyse(db, roleInfo);
  const { counts, toSet, review, duplicates, classRows, duplicateGroups } = analysis;

  writeCsv(path.join(runDir, "duplicates.csv"), ["field", "severity", "role", "value", "user_id", "group_size"], duplicates);
  writeCsv(path.join(runDir, "review.csv"), ["user_id", "reason", "current_role", "planned_role", "studio_roles", "user_type"], review);
  writeCsv(path.join(runDir, "classes.csv"), ["school_code", "class", "section", "students"], classRows);

  console.log(`  users:                 ${counts.users}`);
  console.log(`  already have a role:   ${counts.keep}`);
  console.log(`  will get student:      ${counts.set[ROLE.STUDENT]}`);
  console.log(`  will get school_admin: ${counts.set[ROLE.SCHOOL_ADMIN]}`);
  console.log(`  unknown role (kept):   ${counts.invalid}`);
  console.log(`  for review:            ${review.length} (review.csv)`);
  console.log(`  duplicate groups:      phone ${duplicateGroups.phone}, email ${duplicateGroups.email}, username ${duplicateGroups.username} (duplicates.csv)`);

  const blocking = duplicateGroups.phone + duplicateGroups.email;
  const summary = {
    runId,
    mode: CONFIG.apply ? "apply" : "dry-run",
    database: db.databaseName,
    counts,
    duplicateGroups,
    reviewCount: review.length,
    blockedByDuplicates: blocking > 0,
    backupCollection: null,
    rolesModified: 0,
    indexes: [],
  };

  if (!CONFIG.apply) {
    writeJson(path.join(runDir, "summary.json"), summary);
    console.log(
      blocking
        ? `\nDry run. --apply would be REFUSED: ${blocking} phone/email duplicate group(s) must be fixed first.`
        : "\nNo changes were written (dry run). Re-run with --apply to update the DB.",
    );
    return;
  }

  if (blocking) {
    writeJson(path.join(runDir, "summary.json"), summary);
    throw new Error(
      `${blocking} phone/email duplicate group(s) within a role (see duplicates.csv). Nothing was written; fix them and run again.`,
    );
  }

  if (toSet.length) {
    const backupName = `user_role_migration_backup_${runId}`;
    summary.backupCollection = backupName;
    console.log(`\nSetting roles (backup: ${backupName})...`);
    summary.rolesModified = await setRoles(db, toSet, backupName);
  } else {
    console.log("\nEvery user already has a role; nothing to set.");
  }

  if (stopRequested) {
    writeJson(path.join(runDir, "summary.json"), summary);
    console.log("Stopped before creating indexes. Run again to finish (already migrated users are skipped).");
    return;
  }

  if (CONFIG.skipIndexes) {
    console.log("\nIndexes skipped (--skip-indexes).");
  } else {
    console.log("\nCreating indexes...");
    summary.indexes = await createIndexes(db, { usernamesUnique: duplicateGroups.username === 0 });
  }

  writeJson(path.join(runDir, "summary.json"), summary);
  console.log(`\nDone. Roles set on ${summary.rolesModified} user(s).`);
  if (summary.backupCollection) {
    console.log(`Rollback with: node scripts/migrateUserRoles.js --rollback=${summary.backupCollection} --apply`);
  }
}

async function runRollback(db, runDir) {
  const exists = await db.listCollections({ name: CONFIG.rollback }, { nameOnly: true }).hasNext();
  if (!exists) throw new Error(`Backup collection ${CONFIG.rollback} does not exist`);

  const entries = await db.collection(CONFIG.rollback).find({}).toArray();
  console.log(`Backup entries: ${entries.length}`);

  // Only roles still equal to what the migration set are removed; a role changed
  // since (e.g. a user made a teacher) is kept.
  const users = db.collection(USERS);
  let wouldChange = 0;
  let changed = 0;
  for (let i = 0; i < entries.length; i += BATCH_SIZE) {
    if (stopRequested) break;
    const batch = entries.slice(i, i + BATCH_SIZE);
    const ops = batch.map((e) => ({
      updateOne: {
        filter: { _id: e._id, role: e.new_role },
        update: isMissingRole(e.previous_role) ? { $unset: { role: "" } } : { $set: { role: e.previous_role } },
      },
    }));
    if (CONFIG.apply) {
      changed += (await users.bulkWrite(ops, { ordered: false })).modifiedCount;
    } else {
      wouldChange += await users.countDocuments({
        $or: batch.map((e) => ({ _id: e._id, role: e.new_role })),
      });
    }
  }

  writeJson(path.join(runDir, "summary.json"), {
    mode: CONFIG.apply ? "rollback-apply" : "rollback-dry-run",
    backupCollection: CONFIG.rollback,
    entries: entries.length,
    changed: CONFIG.apply ? changed : wouldChange,
  });

  console.log(CONFIG.apply ? `Roles restored on ${changed} user(s).` : `Would restore ${wouldChange} user(s).`);
  console.log(
    "Indexes are not dropped by rollback. They are harmless to old code; drop them by hand if needed:\n" +
      '  db.users.dropIndex("role_1"); db.users.dropIndex("phone_1_role_1");\n' +
      '  db.users.dropIndex("email_1_role_1"); db.users.dropIndex("username_unique")',
  );
  if (!CONFIG.apply) console.log("\nNo changes were written (dry run). Re-run with --apply to restore.");
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

async function main() {
  if (!process.env.MONGO_URI) throw new Error("MONGO_URI is not set (expected in backend/.env)");

  const runId = new Date().toISOString().replace(/[:.]/g, "-");
  const runDir = path.join(CONFIG.outDir, `${CONFIG.rollback ? "role-rollback" : "role-migration"}-${runId}`);
  fs.mkdirSync(runDir, { recursive: true });

  // autoIndex off: no model is loaded here, and none may build indexes as a side effect.
  await mongoose.connect(process.env.MONGO_URI, { autoIndex: false });
  const db = mongoose.connection.db;

  console.log("=======================================");
  console.log(`Mode:     ${CONFIG.apply ? "APPLY (DB WILL BE UPDATED)" : "DRY-RUN (no DB writes)"}`);
  console.log(`Task:     ${CONFIG.rollback ? `rollback from ${CONFIG.rollback}` : "set user roles + create indexes"}`);
  console.log(`Database: ${maskUri(process.env.MONGO_URI).split("?")[0]} -> ${db.databaseName}`);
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
    else await runMigration(db, runDir, runId);
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error("FAILED:", err.message);
  process.exitCode = 1;
  mongoose.disconnect().catch(() => {});
});
