// My Learning progress + My List (MY-LEARNING-API.md §1-2): auth matrix, ownership, validation, unique-video counts.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import mongoose from "mongoose";
import request from "supertest";
import { bearer, createProfile, createUser, legacyToken, startApp } from "./helpers.js";

const oid = () => new mongoose.Types.ObjectId();
let ctx;
let a; // student A auth
let b; // student B auth
let studentA;
const cat = { course: oid(), cls: oid(), subject: oid(), ch1: oid(), ch2: oid(), series1: oid(), series2: oid(), eps: [oid(), oid(), oid(), oid()] };

const get = (path, auth) => request(ctx.app).get(path).set(auth);
const body = (res) => res.body.response;

before(async () => {
  ctx = await startApp();
  studentA = await createUser({ name: "Asha Rao", first_name: "Asha", class: "9" });
  const studentB = await createUser({ name: "Bala" });
  a = bearer(await legacyToken(studentA));
  b = bearer(await legacyToken(studentB));
  const db = mongoose.connection;
  const live = { is_active: true, is_archived: false };
  await db.collection("courses").insertOne({ _id: cat.course, title: "IIT Foundation", slug: "iitf", ...live });
  await db.collection("classes").insertOne({ _id: cat.cls, title: "9", slug: "c9", course_ids: [cat.course], ...live });
  await db.collection("subjects").insertOne({ _id: cat.subject, title: "Mathematics", slug: "maths", order: 1, course_ids: [cat.course], class_ids: [cat.cls], ...live });
  await db.collection("chapters").insertMany([
    { _id: cat.ch1, title: "Exponents and Powers", slug: "exp", chapter_order: 4, subject_ids: [cat.subject], class_ids: [cat.cls], course_ids: [cat.course], ...live },
    { _id: cat.ch2, title: "Sets and Numbers", slug: "sets", chapter_order: 1, subject_ids: [cat.subject], class_ids: [cat.cls], course_ids: [cat.course], ...live },
  ]);
  const series = { sho_type: 2, is_active: 1, is_archived: 0, is_published: 1, course: cat.course, classes: cat.cls, subject: cat.subject };
  await db.collection("masterdetails").insertMany([
    { _id: cat.series1, title: "Exp series", chapter: cat.ch1, ...series },
    { _id: cat.series2, title: "Sets series", chapter: cat.ch2, ...series },
  ]);
  const ep = (i, master, title) => ({ _id: cat.eps[i], master_details_id: master, title, slug: `ep-${i}`, video_duration: "00:10:00", episode_index: i, is_active: true, is_archived: false, is_published: true });
  // ch1 has ONE video; ch2 has three
  await db.collection("shoseriesepisodes").insertMany([ep(0, cat.series1, "Laws"), ep(1, cat.series2, "Sets 1"), ep(2, cat.series2, "Sets 2"), ep(3, cat.series2, "Sets 3")]);
  const pid = (await createProfile(studentA, { first_name: "Asha", last_name: "Rao" }))._id;
  const { default: Watch } = await import("../../models/WatchDurationHistoryStudio.js");
  // A watched the one ch1 video FOUR times (the 400% case) and half of one ch2 video
  const watch = (media, pos) => ({ user_id: studentA._id, profile_id: pid, media_id: media, watched_duration: String(pos), video_duration: "600", updated_at: new Date() });
  await Watch.collection.insertMany([watch(cat.eps[0], 600), watch(cat.eps[0], 600), watch(cat.eps[0], 595), watch(cat.eps[0], 600), watch(cat.eps[1], 200)]);
});
after(() => ctx?.stop());

describe("auth matrix", () => {
  test("401 without a token; 403 for parent / teacher / admin", async () => {
    assert.equal((await request(ctx.app).get("/api/my-learning/overview")).status, 401);
    for (const role of ["parent", "teacher", "admin"]) {
      const u = await createUser({ role });
      const res = await get("/api/my-learning/overview", bearer(await legacyToken(u)));
      assert.equal(res.status, 403, role);
    }
  });
  test("a foreign profile_id is refused", async () => {
    const res = await get("/api/my-learning/overview", { ...a, profile_id: String(oid()) });
    assert.equal(res.status, 403);
  });
});

describe("progress", () => {
  test("overview: header, goal, stats, continue watching with resume position", async () => {
    const res = await get("/api/my-learning/overview", a);
    assert.equal(res.status, 200);
    const o = body(res);
    assert.equal(o.student.firstName, "Asha");
    assert.equal(o.student.className, "Class 9");
    assert.deepEqual(o.goal.allowedValues, [5, 10, 15, 20, 30]);
    assert.equal(o.goal.videosPerDay, 5);
    assert.equal(o.continueWatching.length, 1);
    assert.equal(o.continueWatching[0].contentRef, String(cat.eps[1]));
    assert.equal(o.continueWatching[0].resumePositionSec, 200);
    assert.equal(o.continueWatching[0].percent, 33);
    assert.equal(o.nextBest.reason, "paused");
    assert.equal(o.hasActivity, true);
  });

  test("chapters: unique videos over current chapter size, never above 100% (400% regression)", async () => {
    const res = await get("/api/my-learning/chapters?sort=syllabus", a);
    assert.equal(res.status, 200);
    const rows = body(res).groups.flatMap((g) => g.chapters);
    const exp = rows.find((r) => r.chapterRef === String(cat.ch1));
    const sets = rows.find((r) => r.chapterRef === String(cat.ch2));
    assert.deepEqual([exp.videosDone, exp.videosTotal, exp.percent, exp.state, exp.number], [1, 1, 100, "completed", 4]);
    assert.deepEqual([sets.videosDone, sets.videosTotal, sets.percent, sets.state], [0, 3, 0, "in_progress"]);
    for (const r of rows) assert.ok(r.percent >= 0 && r.percent <= 100 && r.videosDone <= r.videosTotal);
    assert.deepEqual(body(res).totals, { chapters: 2, completed: 1, inProgress: 1, notStarted: 0 });
    const done = body(await get("/api/my-learning/chapters?state=completed", a)).groups.flatMap((g) => g.chapters);
    assert.deepEqual(done.map((r) => r.chapterRef), [String(cat.ch1)]);
  });

  test("another student sees nothing of A's", async () => {
    const o = body(await get("/api/my-learning/overview", b));
    assert.equal(o.continueWatching.length, 0);
    assert.equal(o.hasActivity, false);
    assert.equal(body(await get("/api/my-learning/chapters", b)).groups.length, 0);
  });

  test("goal: allowed values only; saved per profile", async () => {
    assert.equal((await request(ctx.app).put("/api/my-learning/goal").set(a).send({ videosPerDay: 7 })).status, 422);
    assert.equal((await request(ctx.app).put("/api/my-learning/goal").set(a).send({})).status, 422);
    const ok = await request(ctx.app).put("/api/my-learning/goal").set(a).send({ videosPerDay: 15 });
    assert.equal(ok.status, 200);
    assert.equal(body(ok).videosPerDay, 15);
    assert.equal(body(await get("/api/my-learning/overview", a)).goal.videosPerDay, 15);
    assert.equal(body(await get("/api/my-learning/overview", b)).goal.videosPerDay, 5);
  });

  test("query validation", async () => {
    assert.equal((await get("/api/my-learning/chapters?state=nope", a)).status, 422);
    assert.equal((await get("/api/my-learning/chapters?subject=xyz", a)).status, 422);
    assert.equal((await get("/api/my-learning/list?tab=pdfs", a)).status, 422);
    assert.equal((await get("/api/my-learning/list?limit=101", a)).status, 422);
  });
});

describe("my list", () => {
  test("videos (F7 toggle) and notes (F6) with chapter, subject, duration, progress, timestamps", async () => {
    const t = await request(ctx.app).post("/api/bookmarks/toggle").set(a).send({ kind: "video", id: String(cat.eps[1]) });
    assert.equal(t.status, 200);
    const n = await request(ctx.app).post("/api/notes").set(a).send({ video_id: String(cat.eps[0]), timestamp_sec: 95, content: "Laws of exponents\na^m x a^n = a^(m+n) <script>x</script>" });
    assert.equal(n.status, 200);
    const v = body(await get("/api/my-learning/list?tab=videos", a));
    assert.deepEqual(v.counts, { videos: 1, notes: 1 });
    const item = v.items[0];
    assert.equal(item.contentRef, String(cat.eps[1]));
    assert.equal(item.chapterTitle, "Sets and Numbers");
    assert.equal(item.subjectTitle, "Mathematics");
    assert.equal(item.durationSec, 600);
    assert.equal(item.resumePositionSec, 200);
    assert.equal(item.isSample, undefined);
    const notes = body(await get("/api/my-learning/list?tab=notes&q=exponents", a));
    assert.equal(notes.items.length, 1);
    assert.equal(notes.items[0].title, "Laws of exponents");
    assert.equal(notes.items[0].timestampSec, 95);
    assert.equal(notes.items[0].chapterRef, String(cat.ch1));
    assert.match(notes.items[0].content, /<script>/); // stored as text; the client escapes it
    assert.equal(body(await get("/api/my-learning/list?tab=notes&q=nomatch", a)).items.length, 0);
    assert.equal(body(await get(`/api/my-learning/list?tab=notes&chapter=${cat.ch2}`, a)).items.length, 0);
    // B sees none of it
    assert.deepEqual(body(await get("/api/my-learning/list", b)).counts, { videos: 0, notes: 0 });
  });

  test("isSample is sent only with MY_LEARNING_SAMPLE_LABELS=true", async () => {
    await mongoose.connection.collection("bookmarks").updateMany({}, { $set: { isSample: true } });
    assert.equal(body(await get("/api/my-learning/list", a)).items[0].isSample, undefined);
    process.env.MY_LEARNING_SAMPLE_LABELS = "true";
    try {
      assert.equal(body(await get("/api/my-learning/list", a)).items[0].isSample, true);
    } finally {
      delete process.env.MY_LEARNING_SAMPLE_LABELS;
    }
  });
});
