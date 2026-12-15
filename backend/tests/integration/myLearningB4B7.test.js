// My Learning B4–B7 (MY-LEARNING-API.md §4–§7): badges with added fields + summary, privacy-safe study groups with
// DPDP consent and reports, live classes (audience, join window), and the reports summary. The F2 / F9 / F17 routes
// keep their old shapes.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import mongoose from "mongoose";
import request from "supertest";
import { bearer, createUser, legacyToken, startApp } from "./helpers.js";
import { istDay } from "../../lib/istDay.js";

const oid = () => new mongoose.Types.ObjectId();
const MIN = 60_000;
let ctx;
let adult;
let minor;
let consented;
let other;
let A;
let M;
let C;
let O;
let adultPid; // the default profile learnerAuth creates on the first call

const call = (method, path, auth, body) => {
  const r = request(ctx.app)[method](path).set(auth);
  return body === undefined ? r : r.send(body);
};
const out = (res) => res.body.response;

before(async () => {
  ctx = await startApp();
  adult = await createUser({ name: "Asha Kumar", first_name: "Asha", last_name: "kumar", dob: new Date("2000-01-01"), class: "8", school_code: "SCH1" });
  minor = await createUser({ name: "Mira", first_name: "Mira", last_name: "Shah", dob: new Date(Date.now() - 13 * 365 * 24 * 3600_000), class: "8" });
  consented = await createUser({ name: "Kiran", first_name: "Kiran", class: "8" });
  other = await createUser({ name: "Omar", first_name: "Omar", last_name: "Ali", dob: new Date("1999-05-05"), class: "9" });
  await mongoose.connection.collection("users").updateOne({ _id: consented._id }, { $set: { dpdp_consent: { given: true, at: new Date() } } });
  [A, M, C, O] = await Promise.all([adult, minor, consented, other].map(async (u) => bearer(await legacyToken(u))));
  await call("get", "/api/my-learning/live", A);
  adultPid = (await mongoose.connection.collection("profiles").findOne({ user_id: adult._id }))?._id ?? null;
});

after(async () => ctx?.stop?.());

describe("auth", () => {
  test("401 without a token; 403 for a parent on every new route", async () => {
    const parent = bearer(await legacyToken(await createUser({ role: "parent" })));
    for (const path of ["/api/my-learning/badges/summary", "/api/my-learning/groups", "/api/my-learning/live", "/api/my-learning/reports/summary"]) {
      assert.equal((await request(ctx.app).get(path)).status, 401, path);
      assert.equal((await call("get", path, parent)).status, 403, path);
    }
  });
});

describe("B4 badges", () => {
  before(async () => {
    const { default: Badge } = await import("../../models/Badge.js");
    await Badge.insertMany([
      { code: "streak_3", title: "3-day streak", rule: "streak_days", threshold: 3, icon: "flame", order: 1 },
      { code: "videos_1", title: "First lesson", rule: "videos_completed", threshold: 1, icon: "play", order: 10 },
      { code: "xp_1000", title: "1,000 XP", rule: "xp", threshold: 1000, icon: "star", order: 40 },
    ]);
    await mongoose.connection.collection("learner_stats").insertOne({ user_id: adult._id, profile_id: adultPid, xp: 900, current_streak: 2, longest_streak: 9, last_active_day: istDay(), videos_completed_total: 1 });
  });

  test("old route keeps its fields and gains category / remaining / percent / unit + derived badges", async () => {
    const res = await call("get", "/api/gamification/badges", A);
    assert.equal(res.status, 200);
    const list = out(res).badges;
    assert.ok(Array.isArray(list));
    const byCode = new Map(list.map((b) => [b.code, b]));
    for (const k of ["code", "title", "title_hi", "description", "icon", "rule", "threshold", "earned", "earned_at", "progress", "category", "remaining", "percent", "unit"]) assert.ok(k in byCode.get("xp_1000"), k);
    assert.deepEqual(
      ["category", "remaining", "percent", "unit"].map((k) => byCode.get("xp_1000")[k]),
      ["xp", 100, 90, "xp"],
    );
    assert.equal(byCode.get("streak_3").category, "streaks");
    assert.equal(byCode.get("streak_3").unit, "days");
    assert.equal(byCode.get("videos_1").category, "first_steps");
    const derived = byCode.get("ml_chapters_1");
    assert.equal(derived.earned_at, null);
    assert.equal(derived.category, "first_steps");
    assert.equal(derived.unit, "chapters");
    assert.equal(byCode.get("ml_plan_10").category, "planner");
  });

  test("summary: counts, streaks and the closest locked badge", async () => {
    const s = out(await call("get", "/api/my-learning/badges/summary", A));
    assert.equal(s.total, 3 + 6);
    assert.equal(s.currentStreak, 2);
    assert.equal(s.longestStreak, 9);
    assert.equal(s.next.code, "xp_1000");
    assert.equal(s.percent, Math.round((s.earned / s.total) * 100));
  });
});

describe("B5 study groups", () => {
  let group;
  test("minor without consent gets 403 consent_required; adult and consented minor can create / join", async () => {
    const blocked = await call("post", "/api/my-learning/groups", M, { name: "Mira group" });
    assert.equal(blocked.status, 403);
    assert.equal(blocked.body.code, "consent_required");
    const created = await call("post", "/api/my-learning/groups", A, { name: "Algebra friends", class_slug: "class-8" });
    assert.equal(created.status, 200);
    group = out(created);
    assert.match(group.inviteCode, /^[A-Z0-9]{8}$/);
    assert.equal((await call("post", "/api/my-learning/groups/join", M, { invite_code: group.inviteCode })).body.code, "consent_required");
    assert.equal((await call("post", "/api/my-learning/groups/join", C, { invite_code: group.inviteCode })).status, 200);
    assert.equal((await call("post", "/api/my-learning/groups/join", C, { invite_code: "ZZZZZZZZ" })).status, 404);
  });

  test("the F9 routes are unchanged (no consent check there)", async () => {
    const res = await call("get", "/api/groups", A);
    assert.equal(res.status, 200);
    assert.ok(out(res).items.some((g) => g.id === group.id && g.member_count === 2));
  });

  test("list and detail: no raw ids, short names, invite code for the owner only, leaderboard opt-in only", async () => {
    const list = out(await call("get", "/api/my-learning/groups", C));
    assert.equal(list.pagination.total, 1);
    assert.equal(list.items[0].inviteCode, null);
    assert.equal(list.items[0].memberCount, 2);
    await call("put", "/api/leaderboard/opt-in", A, { opt_in: true });
    const res = await call("get", `/api/my-learning/groups/${group.id}`, C);
    assert.equal(res.status, 200);
    const raw = JSON.stringify(res.body);
    for (const u of [adult, consented]) assert.ok(!raw.includes(String(u._id)), "a raw user id leaked");
    const d = out(res);
    assert.equal(d.inviteCode, null);
    assert.equal(d.shareUrl, null);
    assert.deepEqual(d.members.map((m) => [m.displayName, m.you]), [["Kiran", true], ["Asha K", false]]);
    for (const m of d.members) assert.match(m.memberRef, /^[a-f\d]{20}$/);
    assert.deepEqual(d.leaderboard.map((r) => [r.displayName, r.rank]), [["Asha K", 1]]);
    assert.equal(d.youOptedIn, false);
    assert.equal(d.consentRequired, false);
    const owner = out(await call("get", `/api/my-learning/groups/${group.id}`, A));
    assert.equal(owner.youOptedIn, true);
    assert.equal(owner.shareUrl, `/my-learning/groups?join=${group.inviteCode}`);
    assert.equal((await call("get", `/api/my-learning/groups/${group.id}`, O)).status, 404);
    assert.equal((await call("get", "/api/my-learning/groups/nope", A)).status, 422);
  });

  test("report: a member or the group; validation; stored for moderators", async () => {
    const d = out(await call("get", `/api/my-learning/groups/${group.id}`, C));
    const asha = d.members.find((m) => !m.you).memberRef;
    const ok = await call("post", `/api/my-learning/groups/${group.id}/report`, C, { memberRef: asha, reason: "spam", note: "Sends links" });
    assert.equal(ok.status, 200);
    assert.deepEqual(out(ok), { reported: true });
    assert.equal((await call("post", `/api/my-learning/groups/${group.id}/report`, C, { reason: "other" })).status, 200);
    assert.equal((await call("post", `/api/my-learning/groups/${group.id}/report`, C, { memberRef: d.members.find((m) => m.you).memberRef, reason: "spam" })).status, 422);
    assert.equal((await call("post", `/api/my-learning/groups/${group.id}/report`, C, { memberRef: "0".repeat(20), reason: "spam" })).status, 422);
    assert.equal((await call("post", `/api/my-learning/groups/${group.id}/report`, C, { reason: "rude" })).status, 422);
    assert.equal((await call("post", `/api/my-learning/groups/${group.id}/report`, O, { reason: "spam" })).status, 404);
    const rows = await mongoose.connection.collection("group_reports").find({ group_id: new mongoose.Types.ObjectId(group.id) }).toArray();
    assert.equal(rows.length, 2);
    assert.equal(String(rows.find((r) => r.reported_user_id).reported_user_id), String(adult._id));
  });
});

describe("B6 live classes", () => {
  const ids = { soon: oid(), later: oid(), otherClass: oid(), otherSchool: oid(), past: oid(), cancelled: oid(), now: oid() };
  before(async () => {
    const t = Date.now();
    const s = (_id, startMin, extra = {}) => ({ _id, title: `S ${startMin}`, facultyName: "Anita R", scheduledAt: new Date(t + startMin * MIN), durationMin: 45, joinUrl: "https://meet.example.com/x", ...extra });
    await mongoose.connection.collection("livesessions").insertMany([
      s(ids.soon, 5, { className: "8", subject: "Maths" }),
      s(ids.later, 2 * 24 * 60, { className: "Class 8" }),
      s(ids.otherClass, 30, { className: "9" }),
      s(ids.otherSchool, 40, { schoolCode: "SCH2" }),
      s(ids.past, -3 * 60),
      s(ids.cancelled, 60, { isCancelled: true }),
      s(ids.now, -10),
    ]);
  });

  test("upcoming: audience filter, status, counts; joinUrl only when registered and within the window", async () => {
    for (const id of [ids.soon, ids.later]) assert.equal((await call("post", `/api/live/${id}/register`, A)).status, 200);
    const res = await call("get", "/api/my-learning/live", A);
    assert.equal(res.status, 200);
    const d = out(res);
    assert.deepEqual(d.items.map((i) => i.id), [ids.now, ids.soon, ids.later].map(String));
    assert.deepEqual(d.counts, { upcoming: 3, liveNow: 1 });
    const by = new Map(d.items.map((i) => [i.id, i]));
    assert.equal(by.get(String(ids.soon)).joinUrl, "https://meet.example.com/x");
    assert.equal(by.get(String(ids.soon)).status, "upcoming");
    assert.equal(by.get(String(ids.later)).joinUrl, null);
    assert.equal(by.get(String(ids.later)).registered, true);
    assert.equal(by.get(String(ids.now)).status, "live");
    assert.equal(by.get(String(ids.now)).joinUrl, null);
    assert.equal(by.get(String(ids.soon)).endsAt, new Date(new Date(by.get(String(ids.soon)).scheduledAt).getTime() + 45 * MIN).toISOString());
    const otherView = out(await call("get", "/api/my-learning/live", O)).items.map((i) => i.id);
    assert.ok(otherView.includes(String(ids.otherClass)) && !otherView.includes(String(ids.soon)));
  });

  test("past sessions newest first; bad `when` is 422", async () => {
    const d = out(await call("get", "/api/my-learning/live?when=past", A));
    assert.deepEqual(d.items.map((i) => [i.id, i.status]), [[String(ids.past), "ended"]]);
    assert.equal((await call("get", "/api/my-learning/live?when=soon", A)).status, 422);
  });
});

describe("B7 reports summary", () => {
  before(async () => {
    const db = mongoose.connection;
    const { default: Watch } = await import("../../models/WatchDurationHistoryStudio.js");
    await Watch.collection.insertOne({ user_id: adult._id, profile_id: adultPid, media_id: oid(), watched_duration: "600", video_duration: "600", updated_at: new Date() });
    const exam = (userId, pct, at) => ({ userId, uniqueUsername: `u-${oid()}`, status: "completed", exam: "FOUNDATION", userName: "x", subjects: ["Maths"], scorePct: pct, correct: 8, wrong: 1, skipped: 1, createdAt: at });
    await db.collection("assessments").insertMany([exam(adult._id, 80, new Date(Date.now() - 2 * 86_400_000)), exam(adult._id, 64.4, new Date()), exam(other._id, 10, new Date()), { ...exam(adult._id, 0, new Date()), status: "in_progress" }]);
    await db.collection("topic_mastery").insertMany([
      { user_id: adult._id, profile_id: adultPid, topic: "Fractions", subject: "Maths", attempts: 6, correct: 6, mastery: 0.9 },
      { user_id: adult._id, profile_id: adultPid, topic: "Motion", subject: "Science", attempts: 5, correct: 1, mastery: 0.2, chapter_id: oid() },
      { user_id: adult._id, profile_id: adultPid, topic: "Too new", subject: "Science", attempts: 1, correct: 0, mastery: 0 },
    ]);
    await db.collection("weekly_digests").insertOne({ kind: "teacher_student", subjectId: String(adult._id), week: "2026-W50", language: "en", status: "ready", source: "template", generatedAt: new Date(), sections: { week: "Asha studied for 10 minutes." } });
  });

  test("shape, own exams only (newest first, completed), strengths / revision, digest", async () => {
    const res = await call("get", "/api/my-learning/reports/summary", A);
    assert.equal(res.status, 200);
    const r = out(res);
    assert.equal(r.week.end, istDay());
    assert.equal(r.week.studyMinutes, 10);
    assert.equal(r.week.videosCompleted, 1);
    assert.equal(r.week.activeDays, 1);
    assert.deepEqual(r.week.deltas, { studyMinutes: 10, videosCompleted: 1 });
    assert.equal(r.exams.total, 2);
    assert.deepEqual(r.exams.items.map((e) => [e.percent, e.score, e.total, e.title, e.subject]), [[64, 8, 10, "Foundation", "Maths"], [80, 8, 10, "Foundation", "Maths"]]);
    assert.equal(r.exams.items[0].reportPath, `/report/${r.exams.items[0].id}`);
    assert.deepEqual(r.strengths.map((t) => [t.topic, t.mastery]), [["Fractions", 0.9]]);
    assert.equal(r.needsRevision[0].topic, "Motion");
    assert.match(r.needsRevision[0].chapterRef, /^[a-f\d]{24}$/);
    assert.ok(!r.needsRevision.some((t) => t.topic === "Too new"));
    assert.deepEqual(r.digest && [r.digest.summary, r.digest.aiGenerated], ["Asha studied for 10 minutes.", false]);
    assert.deepEqual(r.subjects, []);
  });

  test("another student sees nothing of A's", async () => {
    const r = out(await call("get", "/api/my-learning/reports/summary", O));
    assert.equal(r.exams.total, 1);
    assert.equal(r.digest, null);
    assert.equal(r.week.studyMinutes, 0);
    assert.equal(r.week.deltas.studyMinutes, null);
  });
});
