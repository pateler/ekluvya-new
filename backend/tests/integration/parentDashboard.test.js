// Parent dashboard: ownership, privacy allow-list, class-average cohort, settings and the weekly summary.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import mongoose from "mongoose";
import request from "supertest";
import { bearer, createUser, legacyToken, startApp } from "./helpers.js";

const SECRET = "PRIVATE-MARKER-1f9c";
const oid = () => new mongoose.Types.ObjectId();
let ctx;
let parentA;
let parentB;
let childA;
let childB;
let studentAuth;

const get = (path, auth) => request(ctx.app).get(path).set(auth);
const exam = (userId, percentage) => ({ userId, studentName: "x", examClass: "7", totalQuestions: 10, attempted: 10, unattempted: 0, correct: percentage / 10, wrong: 10 - percentage / 10, percentage, score: percentage / 10, submittedAt: new Date() });

async function family(name, school) {
  const { default: StudentLink } = await import("../../models/StudentLink.js");
  const parent = await createUser({ role: "parent", name: `${name} parent` });
  const child = await createUser({ name, first_name: name, class: "7", school_code: school, email: `${SECRET}-${name}@x.test` });
  await StudentLink.create({ student_id: child._id, linked_user_id: parent._id, link_type: "parent", source: "admin", status: "active" });
  return { parent: bearer(await legacyToken(parent)), child };
}

before(async () => {
  ctx = await startApp();
  ({ parent: parentA, child: childA } = await family("Asha", "S-A"));
  ({ parent: parentB, child: childB } = await family("Bala", "S-B"));
  studentAuth = bearer(await legacyToken(childA));

  const { default: ExamResult } = await import("../../models/ExamResult.js");
  const { default: Watch } = await import("../../models/WatchDurationHistoryStudio.js");
  await ExamResult.create([exam(childA._id, 80), exam(childB._id, 40)]);
  await Watch.collection.insertOne({ user_id: childA._id, media_id: oid(), watched_duration: "600", video_duration: "00:10:00", title: SECRET, updated_at: new Date() });
  for (const name of ["videonotes", "doubts", "learner_bookmarks", "ai_conversations", "aiconversations", "chapter_notes"]) {
    await mongoose.connection.collection(name).insertOne({ userId: childA._id, user_id: childA._id, studentId: childA._id, text: SECRET, body: SECRET, question: SECRET, title: SECRET });
  }
});

after(async () => ctx.stop());

describe("parent dashboard access", () => {
  const paths = (id) => [`/api/parent/children/${id}/dashboard`, `/api/parent/children/${id}/ai-summary`];

  test("a parent reads only their own child", async () => {
    for (const path of paths(childA._id)) assert.equal((await get(path, parentA)).status, 200, path);
    for (const path of paths(childB._id)) assert.equal((await get(path, parentA)).status, 404, path);
    for (const path of paths(childA._id)) assert.equal((await get(path, parentB)).status, 404, path);
    const consent = await request(ctx.app).put(`/api/parent/children/${childB._id}/consent`).set(parentA).send({ granted: true });
    assert.equal(consent.status, 404);
  });

  test("a student is refused (403) and a signed-out caller is refused (401)", async () => {
    assert.equal((await get(`/api/parent/children/${childA._id}/dashboard`, studentAuth)).status, 403);
    assert.equal((await get("/api/parent/preferences", studentAuth)).status, 403);
    assert.equal((await get(`/api/parent/children/${childA._id}/dashboard`, {})).status, 401);
  });

  test("the payload carries progress and results only", async () => {
    const dashboard = await get(`/api/parent/children/${childA._id}/dashboard`, parentA);
    const summary = await get(`/api/parent/children/${childA._id}/ai-summary`, parentA);
    const body = JSON.stringify([dashboard.body, summary.body]);
    assert.ok(!body.includes(SECRET), "private text or contact details leaked");
    assert.ok(!body.includes(String(childB._id)));
    assert.deepEqual(Object.keys(dashboard.body.data).sort(), ["child", "overview", "performance", "progress", "results"]);
    assert.deepEqual(Object.keys(dashboard.body.data.child).sort(), ["class", "first_name", "id", "name", "sample", "track"]);
    assert.equal(dashboard.body.data.child.sample, false);
    assert.equal(dashboard.body.data.overview.videos_watched, 1);
  });

  test("a parent cannot open the child's notes, doubts, bookmarks or tutor chats", async () => {
    for (const path of [`/api/notes?userId=${childA._id}`, `/api/bookmarks?userId=${childA._id}`, `/api/ai/tutor/history?userId=${childA._id}`, `/api/doubts?userId=${childA._id}`]) {
      const res = await get(path, parentA);
      assert.ok(!JSON.stringify(res.body).includes(SECRET), `${path} leaked (status ${res.status})`);
    }
  });
});

describe("class average", () => {
  const comparison = async () => (await get(`/api/parent/children/${childA._id}/dashboard`, parentA)).body.data.performance.comparison;

  test("hidden below five students with results, then shows averages only", async () => {
    const { default: ExamResult } = await import("../../models/ExamResult.js");
    for (let i = 0; i < 3; i += 1) {
      const peer = await createUser({ name: `peer${i}`, class: "7", school_code: "S-A" });
      await ExamResult.create(exam(peer._id, 50));
    }
    assert.deepEqual(await comparison(), { available: false, min_cohort: 5 });
    const fifth = await createUser({ name: "peer4", class: "7", school_code: "S-A" });
    await ExamResult.create(exam(fifth._id, 50));
    assert.deepEqual(await comparison(), { available: true, min_cohort: 5, child_average: 80, class_average: 56 });
  });
});

describe("settings and summary", () => {
  test("settings save, validate and are per parent", async () => {
    const put = (body) => request(ctx.app).put("/api/parent/preferences").set(parentA).send(body);
    assert.equal((await put({ digest_channel: "sms" })).status, 422);
    const saved = await put({ digest_enabled: false, digest_channel: "in_app", quiet_hours: { start: "22:00" } });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.deepEqual(saved.body.data.quiet_hours, { start: "22:00", end: "07:30" });
    assert.equal((await get("/api/parent/preferences", parentB)).body.data.digest_enabled, true);
    const consent = await request(ctx.app).put(`/api/parent/children/${childA._id}/consent`).set(parentA).send({ granted: true });
    assert.equal(consent.body.data.consents.length, 1);
  });

  test("the weekly summary uses the child's figures, is cached, and is empty without activity", async () => {
    const first = (await get(`/api/parent/children/${childA._id}/ai-summary?lang=en`, parentA)).body.data.summary;
    assert.match(first.sections.week, /Asha studied on 1 of the last 7 days: 10 min in total, 1 videos watched and 1 finished/);
    const again = (await get(`/api/parent/children/${childA._id}/ai-summary?lang=en`, parentA)).body.data.summary;
    assert.equal(again.generated_at, first.generated_at);

    const { default: StudentLink } = await import("../../models/StudentLink.js");
    const idle = await createUser({ name: "Idle" });
    const parent = await createUser({ role: "parent", name: "Idle parent" });
    await StudentLink.create({ student_id: idle._id, linked_user_id: parent._id, link_type: "parent", source: "admin", status: "active" });
    const empty = await get(`/api/parent/children/${idle._id}/ai-summary`, bearer(await legacyToken(parent)));
    assert.equal(empty.body.data.summary, null);
  });

  test("a rephrasing that adds a number or contact details is rejected", async () => {
    const { acceptRephrasing } = await import("../../services/parentSummaryService.js");
    const template = { week: "10 min", improved: "a", attention: "b", help: "c" };
    assert.ok(acceptRephrasing(JSON.stringify(template), template));
    assert.equal(acceptRephrasing(JSON.stringify({ ...template, week: "12 min" }), template), null);
    assert.equal(acceptRephrasing(JSON.stringify({ ...template, help: "call 9876543210" }), template), null);
  });
});

describe("dashboard routes: allow-list, audit, validation", () => {
  const settle = () => new Promise((r) => setTimeout(r, 50)); // audit rows are written on 'finish'
  test("replies carry no forbidden keys; child views and summary reads are audited", async () => {
    const { findForbidden } = await import("../../lib/fieldAllowList.js");
    const { default: AccessAudit } = await import("../../models/AccessAudit.js");
    const views = await AccessAudit.countDocuments({ action: "parent_view_child", targetId: String(childA._id) });
    for (const path of [`/api/parent/children/${childA._id}/dashboard`, `/api/parent/children/${childA._id}/ai-summary`, "/api/parent/preferences"]) {
      const res = await get(path, parentA);
      assert.equal(res.status, 200, path);
      assert.deepEqual(findForbidden(res.body.data), [], path);
      assert.ok(!res.text.includes(SECRET), path);
    }
    await settle();
    assert.equal(await AccessAudit.countDocuments({ action: "parent_view_child", targetId: String(childA._id) }), views + 1);
    assert.ok(await AccessAudit.exists({ action: "parent_read_ai_summary", targetId: String(childA._id) }));
    const row = await AccessAudit.findOne({ action: "parent_view_child" }).lean();
    const allowed = new Set(["_id", "__v", "actorId", "role", "targetType", "targetId", "action", "at", "ipHash", "createdAt", "updatedAt"]);
    assert.deepEqual(Object.keys(row).filter((k) => !allowed.has(k)), []); // no PII columns
    assert.notEqual(row.ipHash, "127.0.0.1");
  });
  test("a denied read writes no audit row; a malformed id is rejected before any lookup", async () => {
    const { default: AccessAudit } = await import("../../models/AccessAudit.js");
    assert.equal((await get(`/api/parent/children/${childB._id}/dashboard`, parentA)).status, 404);
    await settle();
    assert.equal(await AccessAudit.countDocuments({ targetId: String(childB._id), actorId: { $exists: true }, action: "parent_view_child" }), 0);
    assert.equal((await get("/api/parent/children/not-an-id/dashboard", parentA)).status, 422);
    assert.equal((await get(`/api/parent/children/${childA._id}/ai-summary?lang=fr`, parentA)).status, 422);
  });
});

describe("preferences stay in step with the v2 channel list", () => {
  test("PUT /preferences digest_channel sets channels for the weekly job", async () => {
    const res = await request(ctx.app).put("/api/parent/preferences").set(parentA).send({ digest_channel: "whatsapp" });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.digest_channel, "whatsapp");
    const v2 = await get("/api/parent/v2/settings", parentA);
    assert.deepEqual(v2.body.data.channels, ["whatsapp"]);
  });
});
