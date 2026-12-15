// Audit phase 4: staff (teacher/parent) username + password rules, lockout and the local-only demo seed guard.
import { test } from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import { BCRYPT_COST, DEMO_USERNAMES, generatePassword, hashPassword, isValidUsername, normalizeUsername, passwordProblem, verifyPassword } from "../lib/staffPassword.js";
import { LOCK_MS, MAX_FAILURES, clearFailures, clearUsername, lockedFor, recordFailure } from "../lib/staffLockout.js";
import { demoSeedAllowed } from "../lib/staffDemo.js";

test("usernames: lower-case, 4-32 of [a-z0-9._]", () => {
  assert.equal(normalizeUsername("  Demo.Teacher "), "demo.teacher");
  for (const ok of ["demo.teacher", "abcd", "a_b.c9", "x".repeat(32)]) assert.equal(isValidUsername(ok), true, ok);
  for (const bad of ["abc", "x".repeat(33), "Demo", "a-b-c", "ab cd", "anita@school", ""]) assert.equal(isValidUsername(bad), false, bad);
  assert.deepEqual(DEMO_USERNAMES, ["demo.teacher", "demo.parent"]);
});

test("password policy: 10+ characters, not the username, not common", () => {
  assert.match(passwordProblem("short1!", "anita.r"), /at least 10/);
  assert.match(passwordProblem("anita.r.2026", "anita.r.2026"), /username/);
  assert.match(passwordProblem("Password123", "anita.r"), /too common/);
  assert.match(passwordProblem("qwertyuiop", "anita.r"), /too common/);
  assert.match(passwordProblem("aaaaaaaaaaaa", "anita.r"), /too easy/);
  assert.equal(passwordProblem("Teach@Demo#2026", "demo.teacher"), null);
  assert.equal(passwordProblem("Parent@Demo#2026", "demo.parent"), null);
});

test("generated passwords pass the policy and differ", () => {
  const seen = new Set();
  for (let i = 0; i < 50; i += 1) {
    const p = generatePassword();
    assert.equal(p.length, 14);
    assert.equal(passwordProblem(p, "someone"), null);
    assert.match(p, /[A-Z]/);
    assert.match(p, /[a-z]/);
    assert.match(p, /\d/);
    assert.match(p, /[@#%*?!]/);
    seen.add(p);
  }
  assert.equal(seen.size, 50);
});

test("hashes are bcrypt cost 12; verify uses the dummy hash for missing accounts", async () => {
  const hash = await hashPassword("Teach@Demo#2026");
  assert.equal(bcrypt.getRounds(hash), BCRYPT_COST);
  assert.equal(await verifyPassword("Teach@Demo#2026", hash), true);
  assert.equal(await verifyPassword("wrong-password", hash), false);
  assert.equal(await verifyPassword("Teach@Demo#2026", undefined), false);
  assert.equal(await verifyPassword("Teach@Demo#2026", "not-a-hash"), false);
});

test("lockout: 5 failures in 15 minutes lock one username+IP pair for 15 minutes", () => {
  const t0 = 1_000_000;
  for (let i = 1; i < MAX_FAILURES; i += 1) assert.equal(recordFailure("lock.user", "10.0.0.1", t0 + i), 0);
  const until = recordFailure("lock.user", "10.0.0.1", t0 + MAX_FAILURES);
  assert.equal(until, t0 + MAX_FAILURES + LOCK_MS);
  assert.ok(lockedFor("lock.user", "10.0.0.1", t0 + 10) > 0);
  assert.equal(lockedFor("lock.user", "10.0.0.2", t0 + 10), 0, "another IP is not locked");
  assert.equal(lockedFor("other.user", "10.0.0.1", t0 + 10), 0, "another username is not locked");
  assert.equal(lockedFor("lock.user", "10.0.0.1", until + 1), 0, "unlocks after 15 minutes");
  clearUsername("lock.user");
  // failures older than the window do not count
  for (let i = 0; i < MAX_FAILURES - 1; i += 1) recordFailure("slow.user", "10.0.0.3", t0 + i);
  assert.equal(recordFailure("slow.user", "10.0.0.3", t0 + 16 * 60 * 1000), 0);
  clearFailures("slow.user", "10.0.0.3");
});

test("the demo seed runs only on a local database outside production", () => {
  const saved = process.env.DEPLOY_ENV;
  try {
    delete process.env.DEPLOY_ENV;
    assert.equal(demoSeedAllowed("mongodb://127.0.0.1:27017/ekluvya_local").ok, true);
    assert.equal(demoSeedAllowed("mongodb://localhost/ekluvya_local").ok, true);
    assert.equal(demoSeedAllowed("mongodb+srv://cluster.example.net/ekluvya").ok, false);
    assert.equal(demoSeedAllowed("mongodb://db.example.net:27017/ekluvya").ok, false);
    assert.equal(demoSeedAllowed("").ok, false);
    process.env.DEPLOY_ENV = "production";
    assert.equal(demoSeedAllowed("mongodb://127.0.0.1:27017/ekluvya_local").ok, false);
  } finally {
    if (saved === undefined) delete process.env.DEPLOY_ENV;
    else process.env.DEPLOY_ENV = saved;
  }
});
