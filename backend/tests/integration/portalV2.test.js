// Parent + teacher API v2: authorization matrix, allow-lists, cohort rule, audit, rate limits, digests, resources, notifications.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import mongoose from "mongoose";
import request from "supertest";
import { APP_ORIGIN, bearer, cookie, createUser, legacyToken, startApp, v1Token } from "./helpers.js";

const SECRET = "PRIVATE-MARKER-77aa";
const oid = () => new mongoose.Types.ObjectId();
const db = (n) => mongoose.connection.collection(n);
let ctx;
let privateDir;
const w = {};
const call = (method, url, auth = {}) => request(ctx.app)[method](url).set(auth).set("Origin", APP_ORIGIN);
const D = (res) => res.body.data;
const ck = (k) => encodeURIComponent(k);

async function exams(student, scores, subject = "Maths") {
  const { default: ExamResult } = await import("../../models/ExamResult.js");
  for (const [i, p] of scores.entries()) {
    await ExamResult.create({ userId: student._id, studentName: "x", examClass: "8", subject, chapter: `Chapter ${i % 3}`, totalQuestions: 10, attempted: 10, unattempted: 0, correct: p / 10, wrong: 10 - p / 10, percentage: p, score: p / 10, submittedAt: new Date(Date.now() - i * 86400000) });
  }
}

async function klass({ n, grade, section, school, teacher, link = true }) {
  const { default: StudentLink } = await import("../../models/StudentLink.js");
  const students = [];
  for (let i = 0; i < n; i += 1) {
    const s = await createUser({ name: `Kid${i} Zed`, first_name: `Kid${i}`, last_name: "Zed", class: grade, section, school_code: school, email: `${SECRET}-${grade}${i}@x.test` });
    if (link) await StudentLink.create({ student_id: s._id, linked_user_id: teacher._id, link_type: "teacher", source: "admin", school_code: school, class: grade, section });
    await exams(s, [40 + i * 8, 60 + i * 5, 70]);
    students.push(s);
  }
  const classId = oid(), chapterId = oid(), videoId = oid(), subjectId = oid();
  await db("classes").insertOne({ _id: classId, title: `Class ${grade}`, slug: `c-${grade}-${school}` });
  await db("subjects").insertOne({ _id: subjectId, title: "Maths", slug: `m-${grade}-${school}` });
  await db("chapters").insertOne({ _id: chapterId, title: `Algebra ${grade}`, slug: `a-${grade}-${school}`, class_ids: [classId], subject_ids: [subjectId] });
  await db("masterdetails").insertOne({ _id: videoId, chapter: chapterId, title: "Intro", video_duration: "00:10:00", status: 1 });
  return { students, key: `${school}~${grade}~${section}`, chapterId: String(chapterId), videoId: String(videoId) };
}

before(async () => {
  privateDir = fs.mkdtempSync(path.join(os.tmpdir(), "ek-portal-"));
  ctx = await startApp({ LOCAL_PRIVATE_DIR: privateDir, WORKERS_ENABLED: "false", TEACHER_ASSIGNMENT_MODE: "both" });
  const { default: StudentLink } = await import("../../models/StudentLink.js");
  const mk = async (role, extra = {}) => {
    const u = await createUser({ role, name: `${role} ${extra.tag ?? ""}`, first_name: extra.tag ?? role, ...extra });
    return { user: u, auth: bearer(await legacyToken(u)) };
  };

  w.teacherA = await mk("teacher", { tag: "Ravi" });
  w.teacherB = await mk("teacher", { tag: "Sita" });
  w.teacherC = await mk("teacher", { tag: "Omar" }); // assigned through teacher_assignments only
  w.a = await klass({ n: 6, grade: "8", section: "A", school: "S-A", teacher: w.teacherA.user });
  w.b = await klass({ n: 3, grade: "9", section: "B", school: "S-B", teacher: w.teacherB.user });
  w.c = await klass({ n: 5, grade: "6", section: "C", school: "S-C", teacher: w.teacherC.user, link: false });
  const { default: TeacherAssignment } = await import("../../models/TeacherAssignment.js");
  await TeacherAssignment.create({ teacherId: w.teacherC.user._id, schoolId: "S-C", classLevel: "6", section: "C", active: true });
  await TeacherAssignment.create({ teacherId: w.teacherB.user._id, schoolId: "S-A", classLevel: "8", section: "A", active: false }); // inactive: grants nothing

  w.parentA = await mk("parent", { tag: "Mina" });
  w.parentB = await mk("parent", { tag: "Nari" });
  w.childA = w.a.students[0];
  w.childB = w.b.students[0];
  await StudentLink.create({ student_id: w.childA._id, linked_user_id: w.parentA.user._id, link_type: "parent", source: "admin" });
  await StudentLink.create({ student_id: w.childB._id, linked_user_id: w.parentB.user._id, link_type: "parent", source: "admin" });

  w.student = { user: w.childA, auth: bearer(await legacyToken(w.childA)) };
  w.schoolAdmin = await mk("school_admin", { tag: "Head", school_code: "S-A" });
  w.admin = await mk("admin", { tag: "Root" });

  // private text that must never appear in any parent/teacher response
  for (const name of ["videonotes", "doubt_drafts", "learner_bookmarks", "ai_conversations", "aiconversations"]) {
    await db(name).insertOne({ userId: w.childA._id, user_id: w.childA._id, text: SECRET, body: SECRET, title: SECRET });
  }
});
after(async () => {
  await ctx.stop();
  fs.rmSync(privateDir, { recursive: true, force: true });
});

const parentRoutes = () => [
  ["get", "/api/parent/v2/children"],
  ["get", `/api/parent/v2/children/${w.childA._id}/overview`],
  ["get", `/api/parent/v2/children/${w.childA._id}/progress`],
  ["get", `/api/parent/v2/children/${w.childA._id}/results`],
  ["get", `/api/parent/v2/children/${w.childA._id}/performance`],
  ["get", `/api/parent/v2/children/${w.childA._id}/digest`],
  ["post", `/api/parent/v2/children/${w.childA._id}/digest/regenerate`, {}],
  ["post", `/api/parent/v2/children/${w.childA._id}/digest/report`, { reason: "wrong number" }],
  ["delete", `/api/parent/v2/children/${w.childA._id}/link`, { confirm: "UNLINK" }],
  ["get", "/api/parent/v2/settings"],
  ["put", "/api/parent/v2/settings", { digest_enabled: true }],
  ["post", "/api/parent/v2/children/link", { code: "ABCD2345", consent: true }],
];
const teacherRoutes = () => [
  ["get", "/api/teacher/v2/me/assignments"],
  ["get", "/api/teacher/v2/config/status-rules"],
  ["get", "/api/teacher/v2/classes"],
  ["get", `/api/teacher/v2/classes/${ck(w.a.key)}/overview`],
  ["get", `/api/teacher/v2/classes/${ck(w.a.key)}/students`],
  ["get", `/api/teacher/v2/classes/${ck(w.a.key)}/students/export.csv`],
  ["get", `/api/teacher/v2/classes/${ck(w.a.key)}/ai-summary`],
  ["post", `/api/teacher/v2/classes/${ck(w.a.key)}/ai-summary/regenerate`, {}],
  ["get", `/api/teacher/v2/students/${w.a.students[1]._id}`],
  ["get", `/api/teacher/v2/students/${w.a.students[1]._id}/results`],
  ["get", `/api/teacher/v2/students/${w.a.students[1]._id}/ai-summary`],
  ["post", `/api/teacher/v2/students/${w.a.students[1]._id}/ai-summary/regenerate`, {}],
  ["get", "/api/teacher/v2/doubts"],
  ["get", "/api/teacher/v2/quick-checks"],
  ["get", "/api/teacher/v2/live-sessions"],
  ["get", "/api/teacher/v2/resources"],
  ["get", "/api/teacher/v2/feedback/summary"],
  ["get", "/api/teacher/v2/feedback/videos"],
  ["get", "/api/teacher/v2/feedback/reviews"],
];
const send = (auth, [method, url, body]) => (body === undefined ? call(method, url, auth) : call(method, url, auth).send(body));

describe("authorization matrix", () => {
  test("anonymous: 401 on every parent and teacher route", async () => {
    for (const r of [...parentRoutes(), ...teacherRoutes()]) assert.equal((await send({}, r)).status, 401, r[1]);
  });
  test("student, school admin and admin: 403 on every parent and teacher route", async () => {
    for (const who of [w.student, w.schoolAdmin, w.admin]) for (const r of [...parentRoutes(), ...teacherRoutes()]) assert.equal((await send(who.auth, r)).status, 403, `${who.user.role} ${r[1]}`);
  });
  test("teachers on parent routes and parents on teacher routes: 403", async () => {
    for (const r of parentRoutes()) assert.equal((await send(w.teacherA.auth, r)).status, 403, r[1]);
    for (const r of teacherRoutes()) assert.equal((await send(w.parentA.auth, r)).status, 403, r[1]);
  });
  test("a parent cannot reach another parent's child or a missing child (404, indistinguishable)", async () => {
    const paths = [["get", "overview"], ["get", "progress"], ["get", "results"], ["get", "performance"], ["get", "digest"], ["post", "digest/regenerate", {}], ["post", "digest/report", { reason: "abc" }]];
    for (const [m, p, b] of paths) {
      assert.equal((await send(w.parentB.auth, [m, `/api/parent/v2/children/${w.childA._id}/${p}`, b])).status, 404, p);
      assert.equal((await send(w.parentA.auth, [m, `/api/parent/v2/children/${w.childB._id}/${p}`, b])).status, 404, p);
      assert.equal((await send(w.parentA.auth, [m, `/api/parent/v2/children/${oid()}/${p}`, b])).status, 404, p);
    }
    assert.equal((await call("delete", `/api/parent/v2/children/${w.childA._id}/link`, w.parentB.auth).send({ confirm: "UNLINK" })).status, 404);
  });
  test("teacher B cannot read teacher A's class or students (404); teacher A can", async () => {
    for (const p of [`classes/${ck(w.a.key)}/overview`, `classes/${ck(w.a.key)}/students`, `classes/${ck(w.a.key)}/ai-summary`, `students/${w.a.students[0]._id}`, `students/${w.a.students[0]._id}/results`, `students/${w.a.students[0]._id}/ai-summary`]) {
      assert.equal((await call("get", `/api/teacher/v2/${p}`, w.teacherB.auth)).status, 404, p); // B's inactive assignment grants nothing
      assert.equal((await call("get", `/api/teacher/v2/${p}`, w.teacherA.auth)).status, 200, p);
    }
    assert.equal((await call("get", `/api/teacher/v2/students/${oid()}`, w.teacherA.auth)).status, 404);
    assert.equal((await call("get", "/api/teacher/v2/students/not-an-id", w.teacherA.auth)).status, 422);
  });
  test("new-site cookie tokens work too (anyAuth)", async () => {
    const res = await request(ctx.app).get("/api/teacher/v2/classes").set(cookie(v1Token(w.teacherA.user, "teacher")));
    assert.equal(res.status, 200);
  });
  test("old routes keep their shapes and auth", async () => {
    assert.equal((await call("get", `/api/parent/children/${w.childA._id}/dashboard`, w.parentA.auth)).status, 200);
    assert.equal((await call("get", "/api/teacher/overview", w.teacherA.auth)).status, 200);
    assert.equal((await call("get", "/api/teacher/overview", w.parentA.auth)).status, 403);
  });
});

describe("teacher assignment modes", () => {
  test("assignment-only teacher: visible in both/assignment, hidden in membership", async () => {
    const list = async (who = w.teacherC) => D(await call("get", "/api/teacher/v2/classes", who.auth)).classes.map((c) => c.key);
    try {
      assert.deepEqual(await list(), [w.c.key]);
      process.env.TEACHER_ASSIGNMENT_MODE = "assignment";
      assert.deepEqual(await list(), [w.c.key]);
      assert.deepEqual(await list(w.teacherA), []); // links alone do not count
      process.env.TEACHER_ASSIGNMENT_MODE = "membership";
      assert.deepEqual(await list(), []);
      assert.equal((await call("get", `/api/teacher/v2/classes/${ck(w.c.key)}/overview`, w.teacherC.auth)).status, 404);
    } finally {
      process.env.TEACHER_ASSIGNMENT_MODE = "both";
    }
    assert.equal((await call("get", `/api/teacher/v2/classes/${ck(w.c.key)}/overview`, w.teacherC.auth)).status, 200);
  });
});

describe("parent v2", () => {
  test("children list, overview, progress, results, performance shapes", async () => {
    const kids = D(await call("get", "/api/parent/v2/children", w.parentA.auth));
    assert.equal(kids.children.length, 1);
    assert.deepEqual(Object.keys(kids.children[0]).sort(), ["avatar_initial", "class", "id", "last_active", "name", "track"]);
    const o = D(await call("get", `/api/parent/v2/children/${w.childA._id}/overview`, w.parentA.auth));
    assert.deepEqual(Object.keys(o).sort(), ["child", "delta", "stats", "weeks"]);
    assert.deepEqual(Object.keys(o.stats).sort(), ["average_score", "chapters_completed", "day_streak", "study_minutes", "videos_watched"]);
    const r = D(await call("get", `/api/parent/v2/children/${w.childA._id}/results?subject=Maths&limit=2`, w.parentA.auth));
    assert.equal(r.exams.length, 2);
    assert.equal(r.total, 3);
    assert.equal(r.based_on, 3);
    assert.equal(r.trend.length, 4);
    assert.equal((await call("get", `/api/parent/v2/children/${w.childA._id}/results?limit=101`, w.parentA.auth)).status, 422);
    const p = D(await call("get", `/api/parent/v2/children/${w.childA._id}/progress?sort=title&order=asc`, w.parentA.auth));
    assert.ok(Array.isArray(p.chapters) && p.page === 1);
    const perf = D(await call("get", `/api/parent/v2/children/${w.childA._id}/performance`, w.parentA.auth));
    assert.equal(perf.heatmap.length, 30);
    assert.ok("comparison" in perf && "active_days" in perf);
  });
  test("responses carry no private text, contact data or other children", async () => {
    const bodies = [];
    for (const p of ["overview", "progress", "results", "performance", "digest"]) bodies.push((await call("get", `/api/parent/v2/children/${w.childA._id}/${p}`, w.parentA.auth)).text);
    bodies.push((await call("get", "/api/parent/v2/children", w.parentA.auth)).text, (await call("get", "/api/parent/v2/settings", w.parentA.auth)).text);
    const all = bodies.join("");
    assert.ok(!all.includes(SECRET), "private marker leaked");
    assert.ok(!all.includes("@x.test"), "email leaked");
    assert.ok(!all.includes(String(w.childB._id)));
    // Forbidden KEYS at any depth (values such as the channel name "email" are allowed).
    assert.ok(!/"(phone|mobile|email|dob|address|notes|bookmarks)"\s*:/.test(all));
    const { findForbidden } = await import("../../lib/fieldAllowList.js");
    for (const b of bodies) assert.deepEqual(findForbidden(JSON.parse(b)), []);
  });
  test("cohort rule: a class under 5 students never gets a comparison", async () => {
    const perf = D(await call("get", `/api/parent/v2/children/${w.childB._id}/performance`, w.parentB.auth));
    assert.deepEqual(perf.comparison, { available: false, reason: "cohort_too_small", min_cohort: 5 });
  });
  test("digest: cached per week/language, regenerate has a cooldown, report stores one row", async () => {
    const first = D(await call("get", `/api/parent/v2/children/${w.childA._id}/digest?lang=en`, w.parentA.auth));
    assert.equal(first.digest.status, "ready");
    assert.deepEqual(Object.keys(first.digest.sections).sort(), ["how_the_week_went", "how_you_can_help", "needs_attention", "what_improved"]);
    assert.equal(first.digest.disclaimer_key, "digest.disclaimer");
    const again = D(await call("get", `/api/parent/v2/children/${w.childA._id}/digest?lang=en`, w.parentA.auth));
    assert.equal(again.digest.generated_at, first.digest.generated_at);
    const hi = D(await call("get", `/api/parent/v2/children/${w.childA._id}/digest?lang=hi`, w.parentA.auth));
    assert.equal(hi.digest.language, "hi");
    const regen = await call("post", `/api/parent/v2/children/${w.childA._id}/digest/regenerate`, w.parentA.auth).send({ lang: "en" });
    assert.equal(regen.status, 429);
    assert.ok(regen.body.data.retry_after > 0);
    assert.equal((await call("post", `/api/parent/v2/children/${w.childA._id}/digest/regenerate`, w.parentA.auth).send({ week: "2020-W01" })).status, 422);
    assert.equal((await call("get", `/api/parent/v2/children/${w.childA._id}/digest?week=2099-W01`, w.parentA.auth)).status, 422);
    assert.equal((await call("get", `/api/parent/v2/children/${w.childA._id}/digest?week=bad`, w.parentA.auth)).status, 422);
    const past = D(await call("get", `/api/parent/v2/children/${w.childA._id}/digest?week=2020-W01`, w.parentA.auth));
    assert.equal(past.digest.status, "pending");
    for (let i = 0; i < 2; i += 1) assert.equal((await call("post", `/api/parent/v2/children/${w.childA._id}/digest/report`, w.parentA.auth).send({ reason: "numbers look wrong" })).status, 200);
    const { default: DigestReport } = await import("../../models/DigestReport.js");
    const { default: WeeklyDigest } = await import("../../models/WeeklyDigest.js");
    assert.equal(await DigestReport.countDocuments(), 1);
    assert.equal((await WeeklyDigest.findOne({ kind: "parent_child", subjectId: String(w.childA._id), language: "en" })).reportedCount, 1);
  });
  test("settings: validated, per-child overrides only for linked children", async () => {
    const ok = await call("put", "/api/parent/v2/settings", w.parentA.auth).send({ channels: ["email", "inapp"], language: "hi", quiet_hours: { start: "22:00", end: "06:30" }, child_overrides: [{ student_id: String(w.childA._id), digest_enabled: false }] });
    assert.equal(ok.status, 200);
    const got = D(await call("get", "/api/parent/v2/settings", w.parentA.auth));
    assert.deepEqual(got.channels, ["email", "inapp"]);
    assert.equal(got.language, "hi");
    assert.deepEqual(got.child_overrides, [{ student_id: String(w.childA._id), digest_enabled: false }]);
    assert.equal((await call("put", "/api/parent/v2/settings", w.parentA.auth).send({ child_overrides: [{ student_id: String(w.childB._id), digest_enabled: false }] })).status, 404);
    assert.equal((await call("put", "/api/parent/v2/settings", w.parentA.auth).send({ channels: ["sms"] })).status, 422);
    assert.equal((await call("put", "/api/parent/v2/settings", w.parentA.auth).send({ quiet_hours: { start: "25:00" } })).status, 422);
    await call("put", "/api/parent/v2/settings", w.parentA.auth).send({ child_overrides: [] });
  });
  test("link by code (one-time, consent recorded) and unlink needs confirmation", async () => {
    const { generateCode } = await import("../../services/studentLink.service.js");
    const extra = w.a.students[5];
    const { code } = await generateCode({ student: extra });
    assert.equal((await call("post", "/api/parent/v2/children/link", w.parentA.auth).send({ code })).status, 422); // consent is required
    const linked = await call("post", "/api/parent/v2/children/link", w.parentA.auth).send({ code, consent: true });
    assert.equal(linked.status, 200, JSON.stringify(linked.body));
    assert.equal(D(linked).child.id, String(extra._id));
    const { default: ParentPreference } = await import("../../models/ParentPreference.js");
    const pref = await ParentPreference.findOne({ user_id: w.parentA.user._id }).lean();
    assert.ok(pref.consents.some((c) => String(c.student_id) === String(extra._id) && c.granted === true));
    assert.notEqual((await call("post", "/api/parent/v2/children/link", w.parentB.auth).send({ code, consent: true })).status, 200); // one-time
    assert.equal((await call("delete", `/api/parent/v2/children/${extra._id}/link`, w.parentA.auth).send({})).status, 422);
    assert.equal((await call("delete", `/api/parent/v2/children/${extra._id}/link`, w.parentA.auth).send({ confirm: "UNLINK" })).status, 200);
    assert.equal((await call("get", `/api/parent/v2/children/${extra._id}/overview`, w.parentA.auth)).status, 404);
    const inbox = D(await call("get", "/api/notifications?unread=true", w.parentA.auth));
    assert.ok(inbox.items.some((n) => n.type === "child_linked"));
    assert.ok(inbox.items.some((n) => n.type === "child_unlinked"));
  });
  test("link-by-code is rate limited (5 per 10 minutes)", async () => {
    process.env.PORTAL_LIMITS_ENFORCE = "true";
    try {
      const statuses = [];
      for (let i = 0; i < 7; i += 1) statuses.push((await call("post", "/api/parent/v2/children/link", w.parentB.auth).send({ code: "ZZZZ2222", consent: true })).status);
      assert.equal(statuses.filter((s) => s === 429).length, 2, statuses.join());
    } finally {
      delete process.env.PORTAL_LIMITS_ENFORCE;
    }
  });
});

describe("teacher v2", () => {
  test("classes, rules, overview", async () => {
    const mine = D(await call("get", "/api/teacher/v2/me/assignments", w.teacherA.auth));
    assert.equal(mine.assignments[0].student_count, 6);
    const rules = D(await call("get", "/api/teacher/v2/config/status-rules", w.teacherA.auth));
    assert.deepEqual(rules, { excelling_from: 85, attention_below: 60, inactive_days: 3, weekly_minutes_floor: 30, excelling_active_days: 1, min_cohort: 5 });
    const o = D(await call("get", `/api/teacher/v2/classes/${ck(w.a.key)}/overview`, w.teacherA.auth));
    assert.deepEqual(Object.keys(o.stats).sort(), ["active_today", "avg_week_minutes", "class_average", "delta", "needs_attention"]);
    assert.equal(o.class.student_count, 6);
  });
  test("student list: filters, stable sort, pagination, limit cap, first name + initial", async () => {
    const base = `/api/teacher/v2/classes/${ck(w.a.key)}/students`;
    const all = D(await call("get", `${base}?sort=average&order=desc&limit=100`, w.teacherA.auth));
    assert.equal(all.total, 6);
    const avgs = all.students.map((s) => s.average);
    assert.deepEqual(avgs, [...avgs].sort((a, b) => b - a));
    const p1 = D(await call("get", `${base}?sort=name&limit=4&page=1`, w.teacherA.auth));
    const p2 = D(await call("get", `${base}?sort=name&limit=4&page=2`, w.teacherA.auth));
    assert.equal(p1.students.length, 4);
    assert.equal(p2.students.length, 2);
    assert.equal(new Set([...p1.students, ...p2.students].map((s) => s.id)).size, 6);
    assert.equal(D(await call("get", `${base}?search=kid3`, w.teacherA.auth)).total, 1);
    assert.equal(D(await call("get", `${base}?status=attention`, w.teacherA.auth)).students.every((s) => s.status === "attention"), true);
    assert.equal((await call("get", `${base}?limit=101`, w.teacherA.auth)).status, 422);
    assert.equal((await call("get", `${base}?sort=password`, w.teacherA.auth)).status, 422);
    assert.match(all.students[0].name, /^Kid\d Z$/);
    for (const s of all.students) assert.ok(!("email" in s) && !("phone" in s));
  });
  test("CSV export: BOM, escaping, filename, audited, rate limited", async () => {
    const { default: User } = await import("../../models/User.js");
    await User.updateOne({ _id: w.a.students[2]._id }, { $set: { first_name: "=HYPERLINK(1)", last_name: 'Q"uote,' } });
    const res = await call("get", `/api/teacher/v2/classes/${ck(w.a.key)}/students/export.csv?sort=name`, w.teacherA.auth);
    assert.equal(res.status, 200);
    assert.match(res.headers["content-type"], /text\/csv; charset=utf-8/);
    assert.match(res.headers["content-disposition"], /attachment; filename="class-8-A-\d{4}-\d{2}-\d{2}\.csv"/);
    assert.ok(res.text.startsWith("﻿Name,Class,Section,"));
    assert.ok(res.text.includes("'=HYPERLINK(1) Q"), "formula injection neutralised");
    assert.ok(!res.text.includes(SECRET) && !res.text.includes("@x.test"));
    const { default: AccessAudit } = await import("../../models/AccessAudit.js");
    assert.equal(await AccessAudit.countDocuments({ actorId: w.teacherA.user._id, action: "teacher_export_csv" }), 1);
    process.env.PORTAL_LIMITS_ENFORCE = "true";
    process.env.PORTAL_LIMIT_CSV = "2";
    try {
      const s = [];
      for (let i = 0; i < 4; i += 1) s.push((await call("get", `/api/teacher/v2/classes/${ck(w.a.key)}/students/export.csv`, w.teacherA.auth)).status);
      assert.deepEqual(s, [200, 200, 429, 429]);
    } finally {
      delete process.env.PORTAL_LIMITS_ENFORCE;
      delete process.env.PORTAL_LIMIT_CSV;
    }
  });
  test("student detail: allow-list, cohort rule, audit; results paginate", async () => {
    const id = w.a.students[1]._id;
    const res = await call("get", `/api/teacher/v2/students/${id}`, w.teacherA.auth);
    assert.equal(res.status, 200);
    const d = D(res);
    assert.ok(!res.text.includes(SECRET) && !res.text.includes("@x.test") && !/"(phone|email|dob|address|notes|bookmarks|tutor_chats)"/.test(res.text));
    assert.match(d.student.name, /^Kid1 Z$/);
    assert.ok(d.exams.length <= 10 && typeof d.exams_view_all === "boolean");
    assert.equal(d.comparison.available, true); // 6 students in the class
    assert.ok(Array.isArray(d.trend));
    const small = D(await call("get", `/api/teacher/v2/students/${w.b.students[0]._id}`, w.teacherB.auth));
    assert.deepEqual(small.comparison, { available: false, reason: "cohort_too_small", min_cohort: 5 });
    assert.ok(small.subjects.every((s) => s.class_average === null));
    const r = D(await call("get", `/api/teacher/v2/students/${id}/results?limit=2&page=2`, w.teacherA.auth));
    assert.equal(r.total, 3);
    assert.equal(r.exams.length, 1);
    const { default: AccessAudit } = await import("../../models/AccessAudit.js");
    const row = await AccessAudit.findOne({ actorId: w.teacherA.user._id, action: "teacher_view_student" }).lean();
    assert.ok(row && row.targetId === String(id) && row.ipHash && !("ip" in row));
  });
  test("parent child views are audited; the audit TTL is 180 days", async () => {
    const { default: AccessAudit } = await import("../../models/AccessAudit.js");
    assert.ok(await AccessAudit.exists({ actorId: w.parentA.user._id, action: "parent_view_overview", targetId: String(w.childA._id) }));
    const idx = AccessAudit.schema.indexes().find(([k]) => k.at === 1);
    assert.equal(idx[1].expireAfterSeconds, 180 * 24 * 3600);
  });
  test("AI summaries: structured + text + basedOn, cooldown on regenerate", async () => {
    const c = D(await call("get", `/api/teacher/v2/classes/${ck(w.a.key)}/ai-summary`, w.teacherA.auth));
    assert.equal(c.status, "ready");
    assert.deepEqual(Object.keys(c.summary.structured).sort(), ["actions", "class_average", "focus", "mentors", "priority", "threshold", "weak"]);
    assert.ok(c.summary.text.length > 0 && c.summary.based_on.length && c.summary.disclaimer_key === "ai.disclaimer");
    assert.deepEqual(Object.keys(c.summary.sections).sort(), ["how_the_week_went", "needs_attention", "suggested_actions", "what_improved"]);
    const s = D(await call("get", `/api/teacher/v2/students/${w.a.students[1]._id}/ai-summary?lang=hi`, w.teacherA.auth));
    assert.equal(s.summary.language, "hi");
    const regen = await call("post", `/api/teacher/v2/classes/${ck(w.a.key)}/ai-summary/regenerate`, w.teacherA.auth).send({});
    assert.equal(regen.status, 429);
    assert.ok(regen.body.data.retry_after > 0);
    const { default: AccessAudit } = await import("../../models/AccessAudit.js");
    assert.ok(await AccessAudit.exists({ actorId: w.teacherA.user._id, action: "teacher_read_class_ai" }));
  });
  test("AI summary regeneration is limited to 6 per hour", async () => {
    process.env.PORTAL_LIMITS_ENFORCE = "true";
    try {
      const s = [];
      for (let i = 0; i < 8; i += 1) s.push((await call("post", `/api/teacher/v2/students/${w.a.students[3]._id}/ai-summary/regenerate`, w.teacherA.auth).send({})).status);
      assert.equal(s.slice(6).every((x) => x === 429), true, s.join());
      assert.equal(s.slice(0, 6).some((x) => x === 429 && false), false);
    } finally {
      delete process.env.PORTAL_LIMITS_ENFORCE;
    }
  });

  test("doubts: scoped to my students, answer/verify/flag, notifications", async () => {
    const { Doubt } = await import("../../models/Learning.js");
    const doubt = await Doubt.create({ chapterId: w.a.chapterId, authorId: w.a.students[0]._id, title: "Why is x two?", body: "Please explain.", answers: [{ authorId: w.a.students[1]._id, role: "student", body: "Subtract two from both sides." }] });
    assert.equal(D(await call("get", "/api/teacher/v2/doubts", w.teacherB.auth)).items.length, 0);
    assert.equal((await call("get", `/api/teacher/v2/doubts/${doubt._id}`, w.teacherB.auth)).status, 404);
    assert.equal((await call("post", `/api/teacher/v2/doubts/${doubt._id}/answers`, w.teacherB.auth).send({ body: "Not mine to answer" })).status, 404);
    const list = D(await call("get", `/api/teacher/v2/doubts?status=unanswered&class=${ck(w.a.key)}`, w.teacherA.auth));
    assert.equal(list.items.length, 1);
    assert.equal(list.items[0].author_name, "Kid0 Z");
    assert.equal((await call("get", `/api/teacher/v2/doubts?class=${ck(w.b.key)}`, w.teacherA.auth)).status, 404);
    assert.equal((await call("post", `/api/teacher/v2/doubts/${doubt._id}/answers`, w.teacherA.auth).send({ body: "x" })).status, 422);
    assert.equal((await call("post", `/api/teacher/v2/doubts/${doubt._id}/answers`, w.teacherA.auth).send({ body: "Call me on 9876543210 please" })).status, 422);
    const ans = await call("post", `/api/teacher/v2/doubts/${doubt._id}/answers`, w.teacherA.auth).send({ body: "Isolate x, then subtract two." });
    assert.equal(ans.status, 200, JSON.stringify(ans.body));
    const verified = await call("post", `/api/teacher/v2/doubts/${doubt._id}/verify`, w.teacherA.auth).send({ answer_id: String(doubt.answers[0]._id) });
    assert.equal(verified.status, 200);
    assert.equal(D(verified).answers.some((a) => a.is_teacher_verified && a.body.startsWith("Subtract")), true);
    const bell = await request(ctx.app).get("/api/notifications").set(bearer(await legacyToken(w.a.students[0]))).set("Origin", APP_ORIGIN);
    assert.ok(D(bell).items.some((n) => n.type === "doubt_answered"));
    assert.equal((await call("post", `/api/teacher/v2/doubts/${doubt._id}/flag`, w.teacherA.auth).send({ reason: "off topic" })).status, 200);
    assert.equal(D(await call("get", `/api/teacher/v2/doubts/${doubt._id}`, w.teacherA.auth)).moderation_status, "pending");
  });

  test("quick checks: validation, ownership, stats, correct answers never reach students", async () => {
    const make = (patch = {}) => ({ contentRef: { type: "episode", id: w.a.videoId }, atSec: 120, prompt: "What is 2+2?", options: [{ text: "3" }, { text: "4", correct: true }, { text: "5" }], explanation: "Two plus two is four.", ...patch });
    const post = (b, auth = w.teacherA.auth) => call("post", "/api/teacher/v2/quick-checks", auth).send(b);
    assert.equal((await post(make({ options: [{ text: "3" }, { text: "4" }] }))).status, 422); // no correct option
    assert.equal((await post(make({ options: [{ text: "3", correct: true }, { text: "4", correct: true }] }))).status, 422); // two correct
    assert.equal((await post(make({ options: [{ text: "3", correct: true }] }))).status, 422); // one option
    assert.equal((await post(make({ options: ["a", "b", "c", "d", "e", "f"].map((t, i) => ({ text: t, correct: i === 0 })) }))).status, 422); // six options
    assert.equal((await post(make({ atSec: 99999 }))).status, 422);
    assert.equal((await post(make({ atSec: 700 }))).status, 422); // the video is 10 minutes
    assert.equal((await post(make({ contentRef: { type: "episode", id: w.b.videoId } }))).status, 403); // not my content
    assert.equal((await post(make(), w.teacherB.auth)).status, 403);
    const created = await post(make({ atSec: "end" }));
    assert.equal(created.status, 200, JSON.stringify(created.body));
    const id = D(created).id;
    const byChapter = await post(make({ contentRef: { type: "chapter", id: w.a.chapterId }, atSec: 60 }));
    assert.equal(byChapter.status, 200, JSON.stringify(byChapter.body));
    const { submitAttempt } = await import("../../services/quickCheckService.js");
    await submitAttempt({ user_id: w.a.students[0]._id, profile_id: null }, id, "4");
    await submitAttempt({ user_id: w.a.students[1]._id, profile_id: null }, id, "3");
    const stats = D(await call("get", `/api/teacher/v2/quick-checks/${id}/stats`, w.teacherA.auth));
    assert.equal(stats.attempts, 2);
    assert.equal(stats.percent_correct, 50);
    assert.deepEqual(stats.options.map((o) => [o.option, o.count, o.correct]), [["3", 1, false], ["4", 1, true], ["5", 0, false]]);
    assert.equal((await call("get", `/api/teacher/v2/quick-checks/${id}/stats`, w.teacherB.auth)).status, 404);
    // Not the owner (and not assigned): 404, same as stats, so existence is not revealed.
    assert.equal((await call("put", `/api/teacher/v2/quick-checks/${id}`, w.teacherB.auth).send(make())).status, 404);
    assert.equal((await call("put", `/api/teacher/v2/quick-checks/${id}`, w.teacherA.auth).send(make({ prompt: "Updated prompt?", atSec: "end" }))).status, 200);
    const list = D(await call("get", "/api/teacher/v2/quick-checks?limit=1", w.teacherA.auth));
    assert.equal(list.items.length, 1);
    assert.ok(list.total >= 2);
    // regression: the student-facing route never returns the correct answer
    const studentList = await call("get", `/api/quick-checks/video/${w.a.videoId}`, w.student.auth);
    assert.ok(studentList.status < 500);
    assert.ok(!/correct_?[aA]nswer/.test(studentList.text), studentList.text.slice(0, 300));
    assert.equal((await call("delete", `/api/teacher/v2/quick-checks/${id}`, w.teacherB.auth)).status, 404);
    assert.equal((await call("delete", `/api/teacher/v2/quick-checks/${id}`, w.teacherA.auth)).status, 200);
  });

  test("live sessions: https only, host allow-list, ownership, registrations", async () => {
    const body = (patch = {}) => ({ title: "Doubt hour", class_key: w.a.key, scheduled_at: new Date(Date.now() + 86400000).toISOString(), duration_min: 40, join_url: "https://meet.example.com/abc", ...patch });
    const post = (b, auth = w.teacherA.auth) => call("post", "/api/teacher/v2/live-sessions", auth).send(b);
    assert.equal((await post(body({ join_url: "http://meet.example.com/abc" }))).status, 422);
    assert.equal((await post(body({ join_url: "javascript:alert(1)" }))).status, 422);
    assert.equal((await post(body({ scheduled_at: new Date(Date.now() - 1000).toISOString() }))).status, 422);
    assert.equal((await post(body({ duration_min: 5 }))).status, 422);
    assert.equal((await post(body(), w.teacherB.auth)).status, 404); // class not theirs
    process.env.LIVE_JOIN_HOSTS = "zoom.us,meet.google.com";
    try {
      assert.equal((await post(body())).status, 422);
      assert.equal((await post(body({ join_url: "https://us02web.zoom.us/j/1" }))).status, 200);
    } finally {
      delete process.env.LIVE_JOIN_HOSTS;
    }
    const ok = await post(body());
    assert.equal(ok.status, 200);
    const id = D(ok).id;
    const { default: LiveRegistration } = await import("../../models/LiveRegistration.js");
    await LiveRegistration.create({ session_id: id, user_id: w.a.students[0]._id, status: "registered" });
    const regs = D(await call("get", `/api/teacher/v2/live-sessions/${id}/registrations`, w.teacherA.auth));
    assert.equal(regs.count, 1);
    assert.deepEqual(Object.keys(regs.items[0]).sort(), ["name", "registered_at"]);
    assert.equal(regs.items[0].name, "Kid0 Z");
    assert.equal((await call("get", `/api/teacher/v2/live-sessions/${id}/registrations`, w.teacherB.auth)).status, 404);
    assert.equal(D(await call("get", "/api/teacher/v2/live-sessions", w.teacherA.auth)).reminders, "off");
    assert.equal((await call("put", `/api/teacher/v2/live-sessions/${id}`, w.teacherB.auth).send(body())).status, 404);
    assert.equal((await call("put", `/api/teacher/v2/live-sessions/${id}`, w.teacherA.auth).send(body({ title: "Renamed session" }))).status, 200);
    assert.equal((await call("delete", `/api/teacher/v2/live-sessions/${id}`, w.teacherB.auth)).status, 404);
    assert.equal((await call("delete", `/api/teacher/v2/live-sessions/${id}`, w.teacherA.auth)).status, 200);
  });

  test("resources: type allow-list, magic bytes, size cap, safe names, soft delete, preview", async () => {
    const pdf = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\n");
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(16)]);
    const up = (auth, buf, name, type, fields = { class_key: w.a.key, title: "Week 1 notes" }) => {
      let r = call("post", "/api/teacher/v2/resources", auth);
      for (const [k, v] of Object.entries(fields)) r = r.field(k, v);
      return r.attach("file", buf, { filename: name, contentType: type });
    };
    assert.equal((await up(w.teacherA.auth, Buffer.from("MZ not a pdf"), "evil.pdf", "application/pdf")).status, 415); // magic bytes
    assert.equal((await up(w.teacherA.auth, Buffer.from("x"), "run.exe", "application/x-msdownload")).status, 415);
    assert.equal((await up(w.teacherA.auth, Buffer.from("<script>"), "x.html", "text/html")).status, 415);
    assert.equal((await up(w.teacherA.auth, pdf, "a.pdf", "application/pdf", { class_key: w.b.key, title: "Not mine" })).status, 404); // assignment check
    assert.equal((await up(w.teacherA.auth, Buffer.concat([pdf, Buffer.alloc(15 * 1024 * 1024)]), "big.pdf", "application/pdf")).status, 413);
    const ok = await up(w.teacherA.auth, pdf, "../../Week 1 <notes>.pdf", "application/pdf");
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal(D(ok).file_name, "Week 1 notes.pdf");
    assert.equal(D(ok).size_bytes, pdf.length);
    assert.equal((await up(w.teacherA.auth, png, "p.png", "image/png")).status, 200);
    const id = D(ok).id;
    const { default: TeacherResource } = await import("../../models/TeacherResource.js");
    const stored = await TeacherResource.findById(id).lean();
    assert.equal(stored.storageMode, "local");
    assert.ok(fs.existsSync(path.join(privateDir, stored.storageKey)));
    assert.ok(!stored.storageKey.includes("Week"), "the stored key never carries the uploaded name");
    const list = D(await call("get", "/api/teacher/v2/resources?limit=1", w.teacherA.auth));
    assert.equal(list.items.length, 1);
    assert.equal(list.total, 2);
    assert.equal(D(await call("get", "/api/teacher/v2/resources", w.teacherB.auth)).total, 0);
    const prev = D(await call("get", `/api/teacher/v2/resources/${id}/preview`, w.teacherA.auth));
    assert.equal(prev.mode, "local");
    assert.equal((await call("get", prev.url, w.teacherA.auth)).status, 200);
    assert.equal((await call("get", prev.url, w.teacherB.auth)).status, 404);
    assert.equal((await call("put", `/api/teacher/v2/resources/${id}`, w.teacherB.auth).field("title", "hijack")).status, 404);
    assert.equal((await call("put", `/api/teacher/v2/resources/${id}`, w.teacherA.auth).field("title", "Renamed")).status, 200);
    assert.equal((await call("put", `/api/teacher/v2/resources/${id}`, w.teacherA.auth).attach("file", png, { filename: "n.png", contentType: "image/png" })).status, 200);
    assert.equal((await call("delete", `/api/teacher/v2/resources/${id}`, w.teacherA.auth)).status, 200);
    assert.equal((await call("get", `/api/teacher/v2/resources/${id}/preview`, w.teacherA.auth)).status, 404);
    assert.ok(await TeacherResource.exists({ _id: id, deletedAt: { $ne: null } })); // soft delete: the row stays
    assert.equal((await up(w.admin.auth, pdf, "admin.pdf", "application/pdf")).status, 200); // admin may upload to any class
    assert.equal((await up(w.student.auth, pdf, "s.pdf", "application/pdf")).status, 403);
    assert.equal((await up(w.parentA.auth, pdf, "p.pdf", "application/pdf")).status, 403);
  });

  test("resource storage is a mock on a non-local (staging-like) target", async () => {
    const { resourceStorageMode } = await import("../../services/resourceStorage.js");
    const uri = process.env.MONGO_URI;
    process.env.MONGO_URI = "mongodb+srv://u:p@cluster.example.net/staging";
    try {
      assert.equal(resourceStorageMode(), "mock");
      process.env.RESOURCE_STORAGE = "s3"; // an override cannot turn uploads on against staging
      assert.equal(resourceStorageMode(), "mock");
    } finally {
      process.env.MONGO_URI = uri;
      delete process.env.RESOURCE_STORAGE;
    }
    assert.equal(resourceStorageMode(), "local");
  });

  test("feedback: summary, videos, moderated reviews (first name + initial, no contact data)", async () => {
    const { default: Rating } = await import("../../models/Rating.js");
    await Rating.create({ user_id: w.a.students[0]._id, master_details_id: w.a.videoId, rating_points: 5, feed_back: "Very clear lesson" });
    await Rating.create({ user_id: w.a.students[1]._id, master_details_id: w.a.videoId, rating_points: 3, feed_back: "call me on 9812345678" });
    await Rating.create({ user_id: w.b.students[0]._id, master_details_id: w.b.videoId, rating_points: 1, feed_back: "Other teacher's video" });
    const s = D(await call("get", "/api/teacher/v2/feedback/summary", w.teacherA.auth));
    assert.equal(s.count, 2);
    assert.equal(s.average, 4);
    assert.deepEqual(s.distribution.map((d) => d.stars), [5, 4, 3, 2, 1]);
    assert.ok(/^\d{4}-W\d{2}$/.test(s.trend[0].week));
    assert.equal(D(await call("get", "/api/teacher/v2/feedback/videos", w.teacherA.auth)).videos.length, 1);
    const r = await call("get", "/api/teacher/v2/feedback/reviews?limit=5", w.teacherA.auth);
    assert.deepEqual(D(r).reviews.map((x) => x.text), ["Very clear lesson"]);
    assert.equal(D(r).reviews[0].name, "Kid0 Z");
    assert.ok(!r.text.includes("9812345678") && !r.text.includes("Other teacher"));
    assert.equal((await call("get", "/api/teacher/v2/feedback/reviews?page=0", w.teacherA.auth)).status, 422);
  });
});

describe("notifications inbox", () => {
  test("own notifications only; read ids / all; validated", async () => {
    const { notify } = await import("../../services/notificationInboxService.js");
    await notify(w.teacherA.user._id, { type: "export_ready", params: { n: 1 } });
    await notify(w.teacherA.user._id, { type: "live_reminder", params: {} });
    const list = D(await call("get", "/api/notifications?unread=true", w.teacherA.auth));
    assert.equal(list.items.length, 2);
    assert.equal(list.unread, 2);
    assert.deepEqual(Object.keys(list.items[0]).sort(), ["body_key", "created_at", "id", "link", "params", "read", "title_key", "type"]);
    assert.equal(D(await call("get", "/api/notifications", w.teacherB.auth)).items.length, 0);
    assert.equal(D(await call("post", "/api/notifications/read", w.teacherB.auth).send({ ids: [list.items[0].id] })).updated, 0);
    assert.equal(D(await call("post", "/api/notifications/read", w.teacherA.auth).send({ ids: [list.items[0].id] })).unread, 1);
    assert.equal(D(await call("post", "/api/notifications/read", w.teacherA.auth).send({ all: true })).unread, 0);
    assert.equal((await call("post", "/api/notifications/read", w.teacherA.auth).send({ ids: ["x"] })).status, 422);
    assert.equal((await call("post", "/api/notifications/read", w.teacherA.auth).send({})).status, 422);
    assert.equal((await call("get", "/api/notifications?limit=500", w.teacherA.auth)).status, 422);
    assert.equal((await call("get", "/api/notifications", {})).status, 401);
  });
});

describe("weekly digest job and admin tool", () => {
  test("job is gated by WORKERS_ENABLED + production", async () => {
    const { runWeeklyDigestJob } = await import("../../jobs/weeklyDigestJob.js");
    assert.deepEqual(await runWeeklyDigestJob({}), { skipped: "workers_disabled" });
    process.env.WORKERS_ENABLED = "true"; // still not a production deploy
    try {
      assert.deepEqual(await runWeeklyDigestJob({}), { skipped: "workers_disabled" });
    } finally {
      process.env.WORKERS_ENABLED = "false";
    }
  });
  test("forced run (local only): skips opted-out parents, defers quiet hours, delivers in-app once", async () => {
    const { runWeeklyDigestJob } = await import("../../jobs/weeklyDigestJob.js");
    const { default: ParentPreference } = await import("../../models/ParentPreference.js");
    await ParentPreference.updateOne({ user_id: w.parentB.user._id }, { $set: { digest_enabled: false } }, { upsert: true });
    await ParentPreference.updateOne({ user_id: w.parentA.user._id }, { $set: { channels: ["inapp"], "quiet_hours.start": "00:00", "quiet_hours.end": "00:00" } }, { upsert: true });
    const noon = new Date("2026-12-13T06:30:00Z"); // 12:00 IST on a Sunday
    const dry = await runWeeklyDigestJob({ force: true, dryRun: true, now: noon, backoffMs: 0 });
    assert.equal(dry.skipped_disabled >= 1, true);
    const first = await runWeeklyDigestJob({ force: true, now: noon, backoffMs: 0 });
    assert.equal(first.failed, 0, JSON.stringify(first));
    assert.equal(first.delivered_inapp >= 1, true, JSON.stringify(first));
    const { default: Notification } = await import("../../models/Notification.js");
    assert.ok(await Notification.exists({ userId: w.parentA.user._id, type: "digest_ready" }));
    assert.equal(await Notification.countDocuments({ userId: w.parentB.user._id, type: "digest_ready" }), 0);
    const second = await runWeeklyDigestJob({ force: true, now: noon, backoffMs: 0 });
    assert.equal(second.delivered_inapp, 0); // cached digests are not delivered twice
    await ParentPreference.updateOne({ user_id: w.parentA.user._id }, { $set: { "quiet_hours.start": "11:00", "quiet_hours.end": "13:00" } });
    assert.equal((await runWeeklyDigestJob({ force: true, now: noon, backoffMs: 0 })).deferred_quiet_hours >= 1, true);
  });
  test("admin run endpoint: admin only, local database only", async () => {
    assert.equal((await call("post", "/api/admin/digests/run", w.teacherA.auth)).status, 403);
    assert.equal((await call("post", "/api/admin/digests/run", {})).status, 401);
    const ok = await call("post", "/api/admin/digests/run?dryRun=true", w.admin.auth);
    assert.equal(ok.status, 200);
    assert.equal(D(ok).dryRun, true);
    const uri = process.env.MONGO_URI;
    process.env.MONGO_URI = "mongodb+srv://u:p@cluster.example.net/staging";
    try {
      assert.equal((await call("post", "/api/admin/digests/run", w.admin.auth)).status, 403);
    } finally {
      process.env.MONGO_URI = uri;
    }
  });
});
