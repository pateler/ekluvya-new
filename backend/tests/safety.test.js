import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { autoIndexAllowed, isE2eTestUser, mongoConnectOptions, mongoTarget, workersEnabled } from "../lib/safety.js";
import { providerMode } from "../lib/providerMode.js";

const KEYS = ["DEPLOY_ENV", "NODE_ENV", "PROVIDERS_MODE", "SMS_MODE", "PAYMENT_MODE", "DB_AUTO_INDEX", "MONGO_URI", "WORKERS_ENABLED", "E2E_TEST_USERS", "RAZORPAY_KEY_ID"];
const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
afterEach(() => {
  for (const k of KEYS) if (saved[k] === undefined) delete process.env[k];
  else process.env[k] = saved[k];
});

test("providers are live only with DEPLOY_ENV=production and an explicit live mode", () => {
  Object.assign(process.env, { PROVIDERS_MODE: "live", SMS_MODE: "live", NODE_ENV: "production" });
  delete process.env.DEPLOY_ENV;
  assert.equal(providerMode("sms"), "mock"); // NODE_ENV=production alone is not enough
  process.env.DEPLOY_ENV = "production";
  assert.equal(providerMode("sms"), "live");
  delete process.env.SMS_MODE;
  process.env.PROVIDERS_MODE = "";
  assert.equal(providerMode("sms"), "mock"); // production without an explicit live mode stays mock
});

test("a live Razorpay key outside production is forced to mock", () => {
  process.env.RAZORPAY_KEY_ID = "rzp_live_example";
  process.env.PAYMENT_MODE = "live";
  delete process.env.DEPLOY_ENV;
  assert.equal(providerMode("payment"), "mock");
});

test("index builds only on a local database when asked", () => {
  process.env.DB_AUTO_INDEX = "true";
  process.env.MONGO_URI = "mongodb+srv://u:p@cluster0.example.net/staging";
  assert.equal(autoIndexAllowed(), false);
  assert.deepEqual([mongoConnectOptions().autoIndex, mongoConnectOptions().autoCreate], [false, false]);
  process.env.MONGO_URI = "mongodb://127.0.0.1:27018/ekluvya_dev";
  assert.equal(autoIndexAllowed(), true);
});

test("mongoTarget describes the target without credentials or hosts", () => {
  assert.deepEqual(mongoTarget("mongodb+srv://user:secret@cluster0.x.mongodb.net/?retryWrites=true"), { dbName: "test", srv: true, local: false });
  assert.deepEqual(mongoTarget("mongodb://127.0.0.1:27018/ekluvya_dev"), { dbName: "ekluvya_dev", srv: false, local: true });
});

test("workers need WORKERS_ENABLED=true and DEPLOY_ENV=production", () => {
  process.env.WORKERS_ENABLED = "true";
  delete process.env.DEPLOY_ENV;
  assert.equal(workersEnabled(), false);
  process.env.DEPLOY_ENV = "production";
  assert.equal(workersEnabled(), true);
});

test("fixed test OTP: E2E_TEST_USERS only, never in production", () => {
  delete process.env.DEPLOY_ENV;
  process.env.E2E_TEST_USERS = "";
  assert.equal(isE2eTestUser("9876543210"), false);
  process.env.E2E_TEST_USERS = "9876543210, qa@example.com";
  assert.equal(isE2eTestUser("+919876543210"), true);
  assert.equal(isE2eTestUser("QA@example.com"), true);
  assert.equal(isE2eTestUser("9123456789"), false);
  process.env.DEPLOY_ENV = "production";
  assert.equal(isE2eTestUser("9876543210"), false);
});
