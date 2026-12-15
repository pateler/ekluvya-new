// Audit phase 4: username + password sign-in for TEACHER and PARENT accounts, admin provisioning, forgot flow,
// password change, lockout and the local-only demo logins. In-memory Mongo; every request names its own client IP
// (X-Forwarded-For, trust proxy 1) so the per-IP limits of one test never spill into another.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import mongoose from "mongoose";
import request from "supertest";
import { bearer, createUser, legacyToken, startApp } from "./helpers.js";

const INVALID = "Invalid username or password";
let ctx;
let ADMIN;
let ipCounter = 0;
const ip = () => `10.9.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;
const from = (addr) => ({ "X-Forwarded-For": addr });

const login = (body, addr = ip()) => request(ctx.app).post("/api/auth/staff-login").set(from(addr)).send(body);
const admin = () => request(ctx.app);
const create = (body) => admin().post("/api/admin/staff-accounts").set(ADMIN).set(from(ip())).send(body);

let students;
before(async () => {
  ctx = await startApp({ ROLE_LOGIN_ENABLED: "true" });
  ADMIN = bearer(await legacyToken(await createUser({ role: "admin", name: "Admin", first_name: "Admin" })));
  students = [await createUser({ first_name: "Kid", phone: "9811100001" }), await createUser({ first_name: "Kid2", phone: "9811100002" })];
});
after(async () => ctx?.stop?.());

describe("admin provisioning (POST /api/admin/staff-accounts)", () => {
  test("401 without a token, 403 for a non-admin", async () => {
    assert.equal((await request(ctx.app).post("/api/admin/staff-accounts").send({})).status, 401);
    const teacher = bearer(await legacyToken(await createUser({ role: "teacher" })));
    assert.equal((await request(ctx.app).get("/api/admin/staff-accounts").set(teacher)).status, 403);
  });

  test("creates a teacher with a class assignment; the password is returned once, never stored in clear", async () => {
    const res = await create({ role: "teacher", firstName: "Anita", lastName: "R", username: "Anita.R", teacher: { schoolCode: "SCH-1", classLevel: "8", section: "a" } });
    assert.equal(res.status, 201);
    assert.equal(res.headers["cache-control"], "no-store");
    assert.equal(res.body.data.account.username, "anita.r");
    assert.equal(res.body.data.account.mustChangePassword, true);
    assert.equal(typeof res.body.data.password, "string");
    assert.equal(res.body.data.password.length, 14);
    assert.ok(!JSON.stringify(res.body).includes("passwordHash"));
    const id = new mongoose.Types.ObjectId(res.body.data.account.id);
    const raw = await mongoose.connection.collection("users").findOne({ _id: id });
    assert.match(raw.passwordHash, /^\$2[aby]\$12\$/);
    assert.notEqual(raw.passwordHash, res.body.data.password);
    assert.ok(!JSON.stringify(raw).includes(res.body.data.password));
    const assignment = await mongoose.connection.collection("teacher_assignments").findOne({ teacherId: id });
    assert.deepEqual([assignment.schoolId, assignment.classLevel, assignment.section], ["SCH-1", "8", "A"]);
    const audits = await mongoose.connection.collection("staff_account_audits").find({ targetId: id }).toArray();
    assert.deepEqual(audits.map((a) => a.action), ["create"]);
  });

  test("username: validated, unique case-insensitively across every account", async () => {
    assert.equal((await create({ role: "teacher", firstName: "X", username: "ab", teacher: { schoolCode: "S", classLevel: "8" } })).status, 422);
    assert.equal((await create({ role: "teacher", firstName: "X", username: "ANITA.R", teacher: { schoolCode: "S", classLevel: "8" } })).status, 409);
    await createUser({ username: "B2B.Kid", first_name: "B2B" }); // an old admission-login username
    assert.equal((await create({ role: "teacher", firstName: "X", username: "b2b.kid", teacher: { schoolCode: "S", classLevel: "8" } })).status, 409);
    assert.equal((await create({ role: "student", firstName: "X", username: "some.one" })).status, 422);
    assert.equal((await create({ role: "teacher", firstName: "X", username: "some.one" })).status, 422, "teacher needs a class");
  });

  test("creates a parent linked to existing students (by id and by mobile)", async () => {
    assert.equal((await create({ role: "parent", firstName: "P", username: "nobody.parent", parent: { studentPhones: ["9999999999"] } })).status, 422);
    const res = await create({ role: "parent", firstName: "Meera", username: "meera.k", parent: { studentIds: [String(students[0]._id)], studentPhones: ["9811100002"] } });
    assert.equal(res.status, 201);
    assert.equal(res.body.data.links, 2);
    const links = await mongoose.connection.collection("student_links").countDocuments({ linked_user_id: new mongoose.Types.ObjectId(res.body.data.account.id), link_type: "parent", status: "active" });
    assert.equal(links, 2);
  });
});

describe("POST /api/auth/staff-login", () => {
  let teacherPassword;
  before(async () => {
    const res = await create({ role: "teacher", firstName: "Ravi", username: "ravi.t", teacher: { schoolCode: "SCH-1", classLevel: "9" } });
    teacherPassword = res.body.data.password;
  });

  test("success: the old login shape, a working token, must change the password", async () => {
    const res = await login({ username: "Ravi.T", password: teacherPassword });
    assert.equal(res.status, 200);
    for (const key of ["success", "isNewUser", "token", "refreshToken", "deviceInfo", "user"]) assert.ok(key in res.body, key);
    assert.equal(res.body.isNewUser, false);
    assert.equal(res.body.user.account_role, "teacher");
    assert.equal(res.body.mustChangePassword, true);
    assert.ok(!JSON.stringify(res.body).includes("passwordHash"));
    const me = await request(ctx.app).get("/api/auth/profile").set(bearer(res.body.token));
    assert.equal(me.status, 200);
  });

  test("every failure is the same generic 401", async () => {
    const cases = [
      { username: "ravi.t", password: "wrong-password-1" },
      { username: "no.such.user", password: teacherPassword },
      { username: "ravi.t", password: teacherPassword, role: "parent" },
      { username: "", password: "" },
      { username: "x y", password: teacherPassword },
    ];
    for (const body of cases) {
      const res = await login(body);
      assert.equal(res.status, 401, JSON.stringify(body.username));
      assert.equal(res.body.message, INVALID);
    }
  });

  test("students, admins and disabled accounts cannot use it", async () => {
    const { hashPassword } = await import("../../lib/staffPassword.js");
    const passwordHash = await hashPassword("Student@Pass#1");
    await createUser({ username: "stud.ent", passwordHash, first_name: "S" });
    await createUser({ role: "admin", username: "the.admin", passwordHash, first_name: "A" });
    for (const username of ["stud.ent", "the.admin"]) {
      const res = await login({ username, password: "Student@Pass#1" });
      assert.equal(res.status, 401);
      assert.equal(res.body.message, INVALID);
    }
    const made = await create({ role: "teacher", firstName: "Off", username: "off.teacher", teacher: { schoolCode: "S", classLevel: "8" } });
    const off = await admin().put(`/api/admin/staff-accounts/${made.body.data.account.id}/disable`).set(ADMIN).send({ disabled: true });
    assert.equal(off.status, 200);
    assert.equal(off.body.data.account.disabled, true);
    const res = await login({ username: "off.teacher", password: made.body.data.password });
    assert.equal(res.status, 401);
    assert.equal(res.body.message, INVALID);
    const on = await admin().put(`/api/admin/staff-accounts/${made.body.data.account.id}/disable`).set(ADMIN).send({ disabled: false });
    assert.equal(on.body.data.account.disabled, false);
    assert.equal((await login({ username: "off.teacher", password: made.body.data.password })).status, 200);
  });

  test("the old admission login says nothing about staff usernames", async () => {
    const res = await request(ctx.app).post("/api/auth/admission-login").set(from(ip())).send({ admissionNumber: "ravi.t", password: "whatever-123" });
    assert.equal(res.status, 401);
    assert.equal(res.body.message, INVALID);
  });

  test("5 failures for one username from one IP lock it for 15 minutes (429 + Retry-After)", async () => {
    const addr = ip();
    for (let i = 1; i <= 4; i += 1) assert.equal((await login({ username: "ravi.t", password: `wrong-pass-${i}` }, addr)).status, 401);
    const fifth = await login({ username: "ravi.t", password: "wrong-pass-5" }, addr);
    assert.equal(fifth.status, 429);
    assert.equal(fifth.body.message, INVALID);
    assert.ok(Number(fifth.headers["retry-after"]) > 800);
    const right = await login({ username: "ravi.t", password: teacherPassword }, addr);
    assert.equal(right.status, 429, "the right password is refused while locked");
    assert.equal((await login({ username: "ravi.t", password: teacherPassword })).status, 200, "another IP is not locked");
    // unknown usernames lock the same way (no account enumeration)
    for (let i = 1; i <= 4; i += 1) await login({ username: "ghost.user", password: `nope-nope-${i}` }, addr);
    assert.equal((await login({ username: "ghost.user", password: "nope-nope-5" }, addr)).status, 429);
  });

  test("10 attempts per minute per IP", async () => {
    const addr = ip();
    for (let i = 0; i < 10; i += 1) assert.equal((await login({ username: `rate.user${i}`, password: "whatever-123" }, addr)).status, 401);
    const res = await login({ username: "ravi.t", password: teacherPassword }, addr);
    assert.equal(res.status, 429);
    assert.equal(res.body.message, INVALID);
    assert.ok(res.headers["retry-after"]);
  });
});

describe("password change, admin reset and forgot", () => {
  let id;
  let password;
  before(async () => {
    const res = await create({ role: "parent", firstName: "Kiran", username: "kiran.p", parent: { studentIds: [String(students[0]._id)] } });
    id = res.body.data.account.id;
    password = res.body.data.password;
  });

  test("change password: checks the current one and the policy, then clears mustChangePassword", async () => {
    const token = (await login({ username: "kiran.p", password })).body.token;
    const change = (body) => request(ctx.app).post("/api/auth/staff-change-password").set(bearer(token)).send(body);
    assert.equal((await change({ currentPassword: "wrong-one-123", newPassword: "Brand#New#Pass1" })).status, 401);
    const weak = await change({ currentPassword: password, newPassword: "password123" });
    assert.equal(weak.status, 400);
    assert.match(weak.body.message, /common/);
    assert.equal((await change({ currentPassword: password, newPassword: "kiran.p" })).status, 400);
    assert.equal((await change({ currentPassword: password, newPassword: "Brand#New#Pass1" })).status, 200);
    const again = await login({ username: "kiran.p", password: "Brand#New#Pass1" });
    assert.equal(again.status, 200);
    assert.equal(again.body.mustChangePassword, false);
    assert.equal((await login({ username: "kiran.p", password })).status, 401);
  });

  test("forgot: the same neutral answer for any username; one open request per real account", async () => {
    const ask = (username) => request(ctx.app).post("/api/auth/staff-forgot").set(from(ip())).send({ username });
    const a = await ask("kiran.p");
    const b = await ask("no.such.user");
    const c = await ask("KIRAN.P");
    assert.equal(a.status, 200);
    assert.equal(a.body.message, b.body.message);
    assert.equal(c.body.message, a.body.message);
    const open = await mongoose.connection.collection("password_reset_requests").countDocuments({ status: "open" });
    assert.equal(open, 1);
    const list = await admin().get("/api/admin/staff-accounts?role=parent&q=kiran").set(ADMIN);
    assert.equal(list.status, 200);
    assert.equal(list.body.data.items[0].resetRequested, true);
    assert.equal(list.body.data.items[0].children, 1);
  });

  test("admin reset: a new password (once), old sessions end, the request closes, audited", async () => {
    const before = await login({ username: "kiran.p", password: "Brand#New#Pass1" });
    const res = await admin().post(`/api/admin/staff-accounts/${id}/reset-password`).set(ADMIN).send({});
    assert.equal(res.status, 200);
    assert.equal(res.body.data.account.mustChangePassword, true);
    const fresh = res.body.data.password;
    assert.equal((await request(ctx.app).get("/api/auth/profile").set(bearer(before.body.token))).status, 401);
    assert.equal((await login({ username: "kiran.p", password: "Brand#New#Pass1" })).status, 401);
    const ok = await login({ username: "kiran.p", password: fresh });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.mustChangePassword, true);
    assert.equal(await mongoose.connection.collection("password_reset_requests").countDocuments({ status: "open" }), 0);
    const actions = (await mongoose.connection.collection("staff_account_audits").find({ targetId: new mongoose.Types.ObjectId(id) }).sort({ at: 1, _id: 1 }).toArray()).map((a) => a.action);
    assert.deepEqual(actions, ["create", "change_password", "reset_password"]);
    assert.equal((await admin().post(`/api/admin/staff-accounts/${String(students[0]._id)}/reset-password`).set(ADMIN).send({})).status, 404, "only staff login accounts");
  });
});

describe("demo logins (local only)", () => {
  test("seeded on the in-memory database: demo.teacher has Class 8 A (12 students), demo.parent has Aarav K and Diya K", async () => {
    const { seedTeacherDemo } = await import("../../scripts/seedTeacherDemo.js");
    const { seedParentDemo } = await import("../../scripts/seedParentDemo.js");
    const { seedStaffDemo, DEMO_LOGINS } = await import("../../scripts/seedStaffDemo.js");
    await seedTeacherDemo();
    await seedParentDemo();
    const out = await seedStaffDemo();
    assert.deepEqual(out, { teacherStudents: 12, parentChildren: 2 });
    await seedStaffDemo(); // idempotent

    const t = await login({ username: "demo.teacher", password: "Teach@Demo#2026" });
    assert.equal(t.status, 200);
    assert.equal(t.body.user.account_role, "teacher");
    assert.equal(t.body.mustChangePassword, false, "demo accounts are exempt");
    const p = await login({ username: "demo.parent", password: "Parent@Demo#2026" });
    assert.equal(p.status, 200);
    assert.equal(p.body.user.account_role, "parent");

    const raw = await mongoose.connection.collection("users").findOne({ _id: DEMO_LOGINS.teacher._id });
    assert.equal(raw.isSample, true);
    const classes = await request(ctx.app).get("/api/teacher/v2/classes").set(bearer(t.body.token));
    assert.equal(classes.status, 200);
    const list = JSON.stringify(classes.body);
    assert.ok(list.includes('"8"') && list.includes('"A"'), "Class 8 section A");
    assert.ok(!list.includes('"section":"B"'), "not section B");
    assert.match(list, /"section":"A"/);
    assert.match(list, /"student_count":12\b/);
    const children = await request(ctx.app).get("/api/parent/children").set(bearer(p.body.token));
    assert.equal(children.status, 200);
    const names = JSON.stringify(children.body);
    assert.ok(names.includes("Aarav") && names.includes("Diya"));
  });

  test("production: the seed refuses and the startup guard reports the demo usernames", async () => {
    const { seedStaffDemo } = await import("../../scripts/seedStaffDemo.js");
    const { demoLoginProblem } = await import("../../lib/staffDemo.js");
    assert.equal(await demoLoginProblem(), null, "outside production nothing is checked");
    process.env.DEPLOY_ENV = "production";
    try {
      await assert.rejects(seedStaffDemo(), /refusing to run: DEPLOY_ENV is production/);
      assert.match(await demoLoginProblem(), /refuses to start/);
    } finally {
      delete process.env.DEPLOY_ENV;
    }
  });
});
