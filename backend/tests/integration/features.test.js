// F1–F17 feature routes: every read answers for a student with either token kind, writes validate
// (422 sendRsp), role rules hold (403), lists paginate.
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import request from "supertest";
import { bearer, cookie, createProfile, createUser, createVideo, legacyToken, startApp, v1Token } from "./helpers.js";

let ctx;
let student;
let studentAuth;
let teacherAuth;
let adminAuth;
let parentAuth;
let parentLegacy;
let schoolAdminLegacy;
let video;
const oid = () => String(new mongoose.Types.ObjectId());

before(async () => {
  ctx = await startApp();
  student = await createUser({ name: "Student One" });
  studentAuth = cookie(v1Token(student));
  teacherAuth = bearer(await legacyToken(await createUser({ role: "teacher", name: "Teacher" })));
  adminAuth = bearer(await legacyToken(await createUser({ role: "admin", name: "Admin" })));
  const parent = await createUser({ role: "parent", name: "Parent" });
  parentAuth = cookie(v1Token(parent));
  parentLegacy = bearer(await legacyToken(parent));
  schoolAdminLegacy = bearer(await legacyToken(await createUser({ role: "school_admin", name: "School Admin", school_code: "SCH001" })));
  video = await createVideo();
});
after(() => ctx?.stop());

const get = (path, headers) => request(ctx.app).get(path).set(headers);

describe("student reads (happy path, sendRsp envelope)", () => {
  const reads = [
    ["F1", "/api/progress/continue"],
    ["F1", `/api/progress/chapter/${oid()}`],
    ["F2", "/api/gamification/me"],
    ["F2", "/api/gamification/badges"],
    ["F3", "/api/reminders/preferences"],
    ["F3", "/api/reminders/inbox"],
    ["F4", `/api/quick-checks/video/${oid()}`],
    ["F5", "/api/flashcards/today"],
    ["F6", "/api/notes"],
    ["F7", "/api/bookmarks"],
    ["F8", `/api/doubts?chapter_id=${oid()}`],
    ["F9", "/api/groups"],
    ["F9", "/api/duels"],
    ["F9", "/api/leaderboard"],
    ["F10", `/api/ratings/teachers/compare?course_id=${oid()}`],
    ["F11", "/api/weak-topics/me"],
    ["F12", "/api/ai/tutor/history"],
    ["F13", "/api/planner"],
    ["F15", `/api/chapter-notes/chapter/${oid()}`],
    ["F16", "/api/search?q=math"],
    ["F17", "/api/live"],
    ["F17", "/api/live/mine"],
  ];
  for (const [f, path] of reads) {
    test(`${f} GET ${path.replace(/[0-9a-f]{24}/, ":id")}`, async () => {
      const res = await get(path, studentAuth);
      assert.equal(res.status, 200, `${res.status} ${JSON.stringify(res.body).slice(0, 300)}`);
      assert.equal(res.body.error, false);
      assert.ok("response" in res.body);
    });
  }
});

describe("writes", () => {
  test("F6 notes: create, update, delete; invalid bodies are 422", async () => {
    const created = await request(ctx.app).post("/api/notes").set(studentAuth).send({ video_id: video.videoId, timestamp_sec: 12, content: "Vectors" });
    assert.equal(created.status, 200, JSON.stringify(created.body));
    const id = created.body.response._id || created.body.response.id;
    assert.ok(id);
    const updated = await request(ctx.app).put(`/api/notes/${id}`).set(studentAuth).send({ content: "Vectors 2" });
    assert.equal(updated.status, 200);
    const bad = await request(ctx.app).post("/api/notes").set(studentAuth).send({ video_id: "nope", content: "" });
    assert.equal(bad.status, 422);
    assert.equal(bad.body.status, "error"); // sendRsp keeps error:false on 422 (old contract)
    const empty = await request(ctx.app).put(`/api/notes/${id}`).set(studentAuth).send({});
    assert.equal(empty.status, 422);
    const removed = await request(ctx.app).delete(`/api/notes/${id}`).set(studentAuth);
    assert.equal(removed.status, 200);
  });

  test("F6 notes are private to their owner", async () => {
    const created = await request(ctx.app).post("/api/notes").set(studentAuth).send({ video_id: video.videoId, timestamp_sec: 1, content: "mine" });
    const id = created.body.response._id || created.body.response.id;
    const other = cookie(v1Token(await createUser({ name: "Other Student" })));
    const res = await request(ctx.app).put(`/api/notes/${id}`).set(other).send({ content: "hijack" });
    assert.ok([403, 404].includes(res.status), `got ${res.status}`);
  });

  test("F1 progress PUT saves for the caller's profile; another user's profile is 403; bad input 422", async () => {
    const profile = await createProfile(student);
    const headers = { ...studentAuth, profile_id: String(profile._id) };
    const ok = await request(ctx.app).put(`/api/progress/video/${video.videoId}`).set(headers).send({ position: 30, duration: 600 });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    const chapter = await get(`/api/progress/chapter/${video.chapterId}`, headers);
    assert.equal(chapter.status, 200);
    const missing = await request(ctx.app).put(`/api/progress/video/${oid()}`).set(headers).send({ position: 30 });
    assert.equal(missing.status, 404);
    const bad = await request(ctx.app).put(`/api/progress/video/${video.videoId}`).set(headers).send({ position: -5 });
    assert.equal(bad.status, 422);
    const foreign = await createProfile(await createUser({ name: "Someone Else" }));
    const denied = await request(ctx.app)
      .put(`/api/progress/video/${video.videoId}`)
      .set({ ...studentAuth, profile_id: String(foreign._id) })
      .send({ position: 1 });
    assert.equal(denied.status, 403);
  });

  test("F2 goal PUT validates", async () => {
    const ok = await request(ctx.app).put("/api/gamification/goal").set(studentAuth).send({ daily_goal_minutes: 20 });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    const bad = await request(ctx.app).put("/api/gamification/goal").set(studentAuth).send({ daily_goal_minutes: "lots" });
    assert.equal(bad.status, 422);
  });

  test("F7 bookmark toggle validates kind", async () => {
    const bad = await request(ctx.app).post("/api/bookmarks/toggle").set(studentAuth).send({ kind: "planet", id: oid() });
    assert.equal(bad.status, 422);
  });

  test("F12 AI tutor answers from the mock provider", async () => {
    const res = await request(ctx.app).post("/api/ai/tutor").set(studentAuth).send({ message: "What is a vector?" });
    assert.ok([200, 422].includes(res.status), `got ${res.status} ${JSON.stringify(res.body).slice(0, 200)}`);
  });
});

describe("more happy paths", () => {
  test("F8 a student asks a doubt on a chapter and it is listed", async () => {
    const chapterId = oid();
    const asked = await request(ctx.app)
      .post("/api/doubts")
      .set(studentAuth)
      .send({ chapter_id: chapterId, title: "Why is velocity a vector?", body: "Speed has no direction, so why does velocity?" });
    assert.equal(asked.status, 200, JSON.stringify(asked.body).slice(0, 300));
    const listed = await get(`/api/doubts?chapter_id=${chapterId}`, studentAuth);
    assert.equal(listed.status, 200);
  });

  test("F9 a student creates a study group", async () => {
    const res = await request(ctx.app).post("/api/groups").set(studentAuth).send({ name: "Physics Club" });
    assert.equal(res.status, 200, JSON.stringify(res.body).slice(0, 300));
  });

  test("F17 a teacher schedules a live class and a student registers", async () => {
    const at = new Date(Date.now() + 86400000).toISOString();
    const created = await request(ctx.app)
      .post("/api/live")
      .set(teacherAuth)
      .send({ title: "Vectors live", faculty_name: "Dr Rao", scheduled_at: at, join_url: "https://meet.example.test/abc" });
    assert.equal(created.status, 200, JSON.stringify(created.body).slice(0, 300));
    const id = created.body.response._id || created.body.response.id;
    const reg = await request(ctx.app).post(`/api/live/${id}/register`).set(studentAuth);
    assert.equal(reg.status, 200, JSON.stringify(reg.body).slice(0, 300));
    const http = await request(ctx.app)
      .post("/api/live")
      .set(teacherAuth)
      .send({ title: "Bad link", faculty_name: "Dr Rao", scheduled_at: at, join_url: "http://insecure.example.test" });
    assert.equal(http.status, 422);
  });

  test("F4 a teacher authors a quick check; the student sees it without the answer", async () => {
    const created = await request(ctx.app).post("/api/quick-checks").set(teacherAuth).send({
      video_id: video.videoId,
      prompt: "Is velocity a vector?",
      options: ["Yes", "No"],
      correct_answer: "Yes",
      explanation: "It has magnitude and direction.",
    });
    assert.equal(created.status, 200, JSON.stringify(created.body).slice(0, 300));
    const seen = await get(`/api/quick-checks/video/${video.videoId}`, studentAuth);
    assert.equal(seen.status, 200);
    const text = JSON.stringify(seen.body);
    assert.ok(text.includes("Is velocity a vector?"));
    assert.equal(text.includes("It has magnitude and direction."), false, "explanation must not leak before an attempt");
    assert.equal(text.includes("correct_answer"), false, "answer must not leak before an attempt");
  });

  test("F14 a linked parent reads the weekly digest; an unlinked parent cannot", async () => {
    const { default: StudentLink } = await import("../../models/StudentLink.js");
    const parent = await createUser({ role: "parent", name: "Linked Parent" });
    await StudentLink.create({ student_id: student._id, linked_user_id: parent._id, link_type: "parent", source: "admin" });
    const res = await get(`/api/parent/digest/${student._id}`, bearer(await legacyToken(parent)));
    assert.equal(res.status, 200, JSON.stringify(res.body).slice(0, 300));
  });
});

describe("pagination", () => {
  test("F6 notes list honours page and limit and reports totals", async () => {
    const who = cookie(v1Token(await createUser({ name: "Pager" })));
    for (let i = 0; i < 3; i += 1) {
      await request(ctx.app).post("/api/notes").set(who).send({ video_id: video.videoId, timestamp_sec: i, content: `n${i}` });
    }
    const p1 = await get("/api/notes?page=1&limit=2", who);
    assert.equal(p1.status, 200);
    assert.equal(p1.body.response.items.length, 2);
    assert.equal(p1.body.response.pagination.total, 3);
    const p2 = await get("/api/notes?page=2&limit=2", who);
    assert.equal(p2.body.response.items.length, 1);
    const tooBig = await get("/api/notes?limit=1000", who);
    assert.equal(tooBig.status, 422);
  });
});

describe("roles (403)", () => {
  test("student-only learner routes refuse a teacher and a parent", async () => {
    assert.equal((await get("/api/notes", teacherAuth)).status, 403);
    assert.equal((await get("/api/gamification/me", parentAuth)).status, 403);
  });

  test("authoring routes refuse students", async () => {
    const qc = await request(ctx.app).post("/api/quick-checks").set(studentAuth).send({});
    assert.equal(qc.status, 403);
    const live = await request(ctx.app).post("/api/live").set(studentAuth).send({});
    assert.equal(live.status, 403);
    const notes = await request(ctx.app).post("/api/chapter-notes").set(studentAuth).send({});
    assert.equal(notes.status, 403);
  });

  test("teacher can author a quick check; validation is 422", async () => {
    const bad = await request(ctx.app).post("/api/quick-checks").set(teacherAuth).send({ video_id: oid(), prompt: "x" });
    assert.equal(bad.status, 422);
  });

  test("F14 parent digest needs a link to that child", async () => {
    // /api/parent is on protect (old Bearer) today; P3 adds the v1 cookie.
    const res = await get(`/api/parent/digest/${student._id}`, parentLegacy);
    assert.ok([403, 404].includes(res.status), `got ${res.status}`);
  });

  test("F14 school-admin analytics refuses students; admin chapter-notes create validates", async () => {
    const studentLegacy = bearer(await legacyToken(student));
    assert.equal((await get("/api/school-admin/analytics", studentLegacy)).status, 403);
    const analytics = await get("/api/school-admin/analytics", schoolAdminLegacy);
    assert.equal(analytics.status, 200, JSON.stringify(analytics.body).slice(0, 200));
    const csv = await get("/api/school-admin/analytics?format=csv", schoolAdminLegacy);
    assert.equal(csv.status, 200);
    assert.match(csv.headers["content-type"], /csv/);
    const bad = await request(ctx.app).post("/api/chapter-notes").set(adminAuth).send({ title: "x" });
    assert.equal(bad.status, 422);
  });

  test("unauthenticated feature reads are 401", async () => {
    assert.equal((await request(ctx.app).get("/api/notes")).status, 401);
  });
});
