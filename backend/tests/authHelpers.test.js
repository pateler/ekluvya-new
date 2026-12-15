import { test } from "node:test";
import assert from "node:assert/strict";
import { localMobile, phoneVariants } from "../lib/phone.js";
import { hashRefreshToken, refreshTokenMatches, sessionIsValid, pushCapped } from "../lib/v1Session.js";

test("phone forms: +91, 91 and 10-digit map to one local number", () => {
  assert.equal(localMobile("+919876543210"), "9876543210");
  assert.equal(localMobile("919876543210"), "9876543210");
  assert.equal(localMobile("9876543210"), "9876543210");
  assert.deepEqual(phoneVariants("+919876543210").slice(0, 3), ["9876543210", "+919876543210", "919876543210"]);
});

test("refresh hashes: exact match only, even for tokens with a shared 72-byte prefix", () => {
  const prefix = "x".repeat(100);
  const stored = hashRefreshToken(`${prefix}A`);
  assert.equal(refreshTokenMatches(`${prefix}A`, stored), true);
  assert.equal(refreshTokenMatches(`${prefix}B`, stored), false);
  assert.equal(refreshTokenMatches(`${prefix}A`, "$2a$08$legacybcrypthash"), false);
});

test("sessions: revoked sid, role change and disabled account are refused", () => {
  const user = { role: "school_admin", is_active: 1, v1SessionIds: ["s1"] };
  assert.equal(sessionIsValid({ role: "schoolAdmin", sid: "s1" }, user), true);
  assert.equal(sessionIsValid({ role: "schoolAdmin", sid: "gone" }, user), false);
  assert.equal(sessionIsValid({ role: "student", sid: "s1" }, user), false);
  assert.equal(sessionIsValid({ role: "schoolAdmin" }, user), true, "pre-sid tokens still pass until they expire");
  assert.equal(sessionIsValid({ sid: "s1" }, { ...user, is_archived: 1 }), false);
});

test("session list keeps the newest DEVICE_LIMIT entries", () => {
  const saved = process.env.DEVICE_LIMIT;
  process.env.DEVICE_LIMIT = "2";
  try {
    assert.deepEqual(pushCapped(["a", "b"], "c"), ["b", "c"]);
  } finally {
    if (saved === undefined) delete process.env.DEVICE_LIMIT;
    else process.env.DEVICE_LIMIT = saved;
  }
});

// MIGRATION-NOTE (audit phase 2): the public dev default must never verify tokens in production.
test("accessSecret refuses the dev default in production", async () => {
  const { accessSecret } = await import("../middleware/v1Auth.js");
  const saved = { NODE_ENV: process.env.NODE_ENV, DEPLOY_ENV: process.env.DEPLOY_ENV, JWT_ACCESS_SECRET: process.env.JWT_ACCESS_SECRET };
  try {
    delete process.env.JWT_ACCESS_SECRET;
    delete process.env.DEPLOY_ENV;
    process.env.NODE_ENV = "test";
    assert.equal(accessSecret(), "ekluvya-dev-access-secret-key-change-in-prod");
    process.env.DEPLOY_ENV = "production";
    const unset = accessSecret();
    assert.notEqual(unset, "ekluvya-dev-access-secret-key-change-in-prod");
    process.env.JWT_ACCESS_SECRET = "ekluvya-dev-access-secret-key-change-in-prod";
    assert.equal(accessSecret(), unset);
    process.env.JWT_ACCESS_SECRET = "x".repeat(40);
    assert.equal(accessSecret(), "x".repeat(40));
  } finally {
    for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
});
