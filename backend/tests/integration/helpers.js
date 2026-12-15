// Integration test harness: an in-memory MongoDB (mongodb-memory-server) per test file, the real
// Express app imported without listening, mock providers, and helpers to mint both kinds of tokens.
// Never connects anywhere but 127.0.0.1 (assertLocalMongo refuses anything else).
import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { assertLocalMongo } from "../../lib/localDb.js";

const random = () => crypto.randomBytes(32).toString("hex");

export const TEST_OTP = "111100";
export const TEST_MOBILE = "9000000001";
/** The site origin the app trusts in tests (CORS + CSRF origin check). */
export const APP_ORIGIN = "http://app.ekluvya.test";

/** Starts Mongo + the app. Env must be set before server.js loads, hence the dynamic import. */
export async function startApp(extraEnv = {}) {
  const mongod = await MongoMemoryServer.create({ instance: { ip: "127.0.0.1" } });
  Object.assign(process.env, {
    NODE_ENV: "test",
    DOTENV_DISABLE: "true",
    SERVER_AUTOSTART: "false",
    MONGO_URI: mongod.getUri("ekluvya_test"),
    JWT_SECRET: random(),
    JWT_ACCESS_SECRET: random(),
    JWT_REFRESH_SECRET: random(),
    RAZORPAY_WEBHOOK_SECRET: random(),
    PROVIDERS_MODE: "mock",
    ALLOWED_ORIGINS: APP_ORIGIN,
    STORAGE_MODE: "local",
    TEST_OTP_MODE: "allowlist",
    TEST_OTP_MOBILES: TEST_MOBILE,
    // T8: the fixed OTP works only for these E2E accounts (the numbers this suite signs in with).
    E2E_TEST_USERS: "9000000001,9000000002,9000000003,9000000004,9000000005,9123456780,9123456789,9700099999,9811100000,9811122233,9811122244,9812345678,9823456789,9876500000",
    REMINDER_WORKER_ENABLED: "false",
    WEEKLY_DIGEST_WORKER_ENABLED: "false",
    ...extraEnv,
  });
  assertLocalMongo(process.env.MONGO_URI, { label: "integration" });
  const { default: app } = await import("../../server.js");
  await mongoose.connect(process.env.MONGO_URI, { autoIndex: true });
  // Unique indexes back the idempotency rules, so build them before any test writes.
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
  return {
    app,
    async stop() {
      await mongoose.disconnect();
      await mongod.stop();
    },
  };
}

let phoneCounter = 0;
export function nextPhone() {
  phoneCounter += 1;
  return `98${String(Date.now()).slice(-4)}${String(phoneCounter).padStart(4, "0")}`;
}

/** Creates a users document. role: student | parent | teacher | school_admin | admin. */
export async function createUser({ role = "student", phone = nextPhone(), name = "Test User", ...rest } = {}) {
  const { default: User } = await import("../../models/User.js");
  return User.create({ name, phone, role, is_active: 1, is_archived: 0, ...rest });
}

/** An old-site Bearer token, registered as an active device the way login does it. */
export async function legacyToken(user) {
  const { default: UserDevice } = await import("../../models/UserDevice.js");
  const id = String(user._id);
  // jwtid keeps two tokens minted in the same second distinct (user_devices.access_token is unique).
  const token = jwt.sign({ id, userId: id, role: user.role || "student" }, process.env.JWT_SECRET, {
    expiresIn: "1h",
    jwtid: crypto.randomUUID(),
  });
  await UserDevice.create({
    user_id: user._id,
    access_token: token,
    refresh_token: random(),
    device_id: `test-${random().slice(0, 8)}`,
    session_id: random().slice(0, 16),
    device_name: "integration test",
    login_type: "mobile",
    ip_address: "127.0.0.1",
    is_active: true,
  });
  return token;
}

/** A new-site access cookie value (ek_access), signed like signAccessToken. */
export function v1Token(user, role = user.role === "school_admin" ? "schoolAdmin" : user.role || "student") {
  return jwt.sign({ sub: String(user._id), role }, process.env.JWT_ACCESS_SECRET, { expiresIn: "15m" });
}

export const bearer = (token) => ({ Authorization: `Bearer ${token}` });
// Browsers send the page's Origin with writes; the CSRF check (middleware/csrf.js) expects it.
export const cookie = (token) => ({ Cookie: `ek_access=${token}`, Origin: APP_ORIGIN });

/** An old-site video (master_details row) that F1/F6 can resolve. Inserted raw: only the fields read. */
export async function createVideo({ chapter = new mongoose.Types.ObjectId(), seconds = 600 } = {}) {
  const { default: MasterDetail } = await import("../../models/MasterDetail.js");
  const _id = new mongoose.Types.ObjectId();
  const mm = String(Math.floor(seconds / 60)).padStart(2, "0");
  const ss = String(seconds % 60).padStart(2, "0");
  await MasterDetail.collection.insertOne({ _id, chapter, video_duration: `00:${mm}:${ss}`, status: 1 });
  return { videoId: String(_id), chapterId: String(chapter) };
}

/** A profile owned by the user (old-site learner data is kept per profile). */
export async function createProfile(user, extra = {}) {
  const { default: Profile } = await import("../../models/Profile.js");
  return Profile.create({ user_id: user._id, first_name: "Learner", is_active: true, is_archived: false, is_default_profile: true, ...extra });
}
