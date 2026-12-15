// A second, throwaway backend for reviewing role screens: in-memory MongoDB, every provider mocked,
// seeded with fixtures (one user per role, the old-shape catalogue, ratings, progress).
//   npm run dev:local      → http://localhost:5001   (frontend: npm run dev:local-api)
// It never reads backend/.env (no staging URI or keys): it sets its own random secrets.
// The old login gives students the test OTP only, so a Bearer token per seeded role is written to
// backend/.local-dev-tokens.json (git-ignored) for screenshots and E2E (localStorage "token").
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MongoMemoryServer } from "mongodb-memory-server";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const secret = () => crypto.randomBytes(32).toString("hex");
const PORT = process.env.DEV_LOCAL_PORT || "5001";

const mongod = await MongoMemoryServer.create({ instance: { ip: "127.0.0.1" } });
Object.assign(process.env, {
  DOTENV_DISABLE: "true",
  NODE_ENV: "development",
  DEPLOY_ENV: "development",
  PORT,
  MONGO_URI: mongod.getUri("ekluvya_local"),
  DB_NAME: "ekluvya_local",
  DB_AUTO_INDEX: "true",
  JWT_SECRET: secret(),
  JWT_ACCESS_SECRET: secret(),
  JWT_REFRESH_SECRET: secret(),
  SESSION_SECRET: secret(),
  RAZORPAY_WEBHOOK_SECRET: secret(),
  PROVIDERS_MODE: "mock",
  STORAGE_MODE: "local",
  WORKERS_ENABLED: "false",
  ROLE_LOGIN_ENABLED: "true", // parent (and teacher) sign-in
  SERVER_AUTOSTART: "false",
  ALLOWED_ORIGINS: "http://localhost:5173,http://localhost:3000,http://localhost:3100",
  // 9000000001 = seeded student; 9000000099 = unseeded, for the new-number sign-up E2E (fixed OTP, in-memory DB only)
  E2E_TEST_USERS: "9000000001,9000000099",
  // "(SAMPLE)" labels on My Learning sample rows (never set on staging or production).
  MY_LEARNING_SAMPLE_LABELS: "true",
});

const { assertLocalMongo } = await import("../lib/localDb.js");
assertLocalMongo(process.env.MONGO_URI, { label: "dev:local" }); // refuses anything that is not loopback
const { default: mongoose } = await import("mongoose");
const { startServer } = await import("../server.js");
startServer();
while (mongoose.connection.readyState !== 1) await new Promise((r) => setTimeout(r, 200));

const { seedDev, DEMO } = await import("./seedDev.js");
await seedDev();
const { seedParentDemo, PARENT_DEMO } = await import("./seedParentDemo.js");
await seedParentDemo();
const { seedTeacherDemo, TEACHER_DEMO } = await import("./seedTeacherDemo.js");
await seedTeacherDemo();
const { seedPortalExtras } = await import("./seedPortalExtras.js");
console.log("[dev:local] portal extras:", JSON.stringify(await seedPortalExtras()));
const { seedMyLearning } = await import("./seedMyLearning.js");
console.log("[dev:local] my learning:", JSON.stringify(await seedMyLearning()));
// MIGRATION-NOTE (audit phase 4): demo username logins, local only (the seed refuses any other database).
const { seedStaffDemo, DEMO_LOGINS } = await import("./seedStaffDemo.js");
console.log("[dev:local] staff demo logins:", JSON.stringify(await seedStaffDemo()));

// A few ratings and some progress so rows show stars and progress bars.
const db = mongoose.connection.db;
const now = new Date();
const student = DEMO.users[0]._id;
for (const [p] of DEMO.providers.entries()) {
  for (const [e, points] of [[0, 5], [1, 4]]) {
    const media = new mongoose.Types.ObjectId(`ca08${p}${e}`.padStart(24, "0"));
    await db.collection("ratings").insertOne({ media_id: media, user_id: student, rating_points: points, feed_back: "", created_at: now, updated_at: now });
  }
}

const { default: UserDevice } = await import("../models/UserDevice.js");
const { default: jwt } = await import("jsonwebtoken");
const tokens = {};
for (const u of [...DEMO.users, PARENT_DEMO.parent, TEACHER_DEMO.teacher]) {
  const id = String(u._id);
  const token = jwt.sign({ id, userId: id, role: u.role }, process.env.JWT_SECRET, { expiresIn: "12h", jwtid: crypto.randomUUID() });
  await UserDevice.create({
    user_id: u._id,
    access_token: token,
    refresh_token: secret(),
    device_id: `local-${u.role}-${id}`,
    session_id: secret().slice(0, 16),
    device_name: "dev:local",
    login_type: "mobile",
    ip_address: "127.0.0.1",
    is_active: true,
  });
  tokens[u === TEACHER_DEMO.teacher ? "teacherDemo" : u === PARENT_DEMO.parent ? "parentDemo" : u.role === "school_admin" ? "schoolAdmin" : u.role] = token;
}
fs.writeFileSync(path.join(root, ".local-dev-tokens.json"), JSON.stringify(tokens, null, 2), { mode: 0o600 });
console.log(`dev:local ready on http://localhost:${PORT} (in-memory DB "ekluvya_local"); role tokens in .local-dev-tokens.json`);
console.log("Demo logins (local only, Login -> \"Parent / Teacher\"):");
for (const d of Object.values(DEMO_LOGINS)) console.log(`   ${d.role.padEnd(7)} username ${d.username.padEnd(13)} password ${d.password}`);

const stop = async () => {
  await mongoose.disconnect().catch(() => {});
  await mongod.stop();
  process.exit(0);
};
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
