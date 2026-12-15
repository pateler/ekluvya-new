// Audit 2026-12-14: old endpoints the completeness matrix found untested (suggestions, sitemap, public lead form) and the
// dev:local My Learning seed additions (bell notices, in-app reminder, flashcards). In-memory Mongo, providers mocked.
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, describe, test } from "node:test";
import mongoose from "mongoose";
import request from "supertest";
import { bearer, createUser, legacyToken, startApp } from "./helpers.js";

// 1x1 transparent PNG.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");
let ctx;
let S;

before(async () => {
  ctx = await startApp();
  S = bearer(await legacyToken(await createUser({ name: "Suggest Er", first_name: "Suggest" })));
});
after(async () => ctx?.stop?.());

describe("POST /api/suggestions (old Suggestion Box)", () => {
  test("401 without a token", async () => {
    const res = await request(ctx.app).post("/api/suggestions").field("title", "t").field("description", "d");
    assert.equal(res.status, 401);
  });
  test("400 when the title or the description is missing", async () => {
    const a = await request(ctx.app).post("/api/suggestions").set(S).field("description", "Some detail");
    assert.equal(a.status, 400);
    assert.equal(a.body.message, "Title is required");
    const b = await request(ctx.app).post("/api/suggestions").set(S).field("title", "Dark mode");
    assert.equal(b.status, 400);
    assert.equal(b.body.message, "Description is required");
  });
  test("200 with an image; the temp upload is removed", async () => {
    const before = fs.existsSync("uploads/suggestions") ? fs.readdirSync("uploads/suggestions").length : 0;
    const res = await request(ctx.app)
      .post("/api/suggestions")
      .set(S)
      .field("title", "Dark mode for quizzes")
      .field("description", "Please add a dark theme to the quiz screen.")
      .attach("image", PNG, { filename: "shot.png", contentType: "image/png" });
    assert.equal(res.status, 200);
    assert.equal(res.body.message, "Suggestion sent successfully");
    const afterCount = fs.existsSync("uploads/suggestions") ? fs.readdirSync("uploads/suggestions").length : 0;
    assert.equal(afterCount, before);
  });
  test("non-image attachments are refused", async () => {
    const res = await request(ctx.app)
      .post("/api/suggestions")
      .set(S)
      .field("title", "x")
      .field("description", "y")
      .attach("image", Buffer.from("hello"), { filename: "a.txt", contentType: "text/plain" });
    assert.notEqual(res.status, 200);
  });
});

describe("GET /sitemap.xml", () => {
  test("200 XML urlset", async () => {
    const res = await request(ctx.app).get("/sitemap.xml");
    assert.equal(res.status, 200);
    assert.match(res.headers["content-type"], /xml/);
    assert.match(res.text, /<urlset/);
  });
});

describe("POST /api/leads/create (old public lead form)", () => {
  test("400 without name/phone or with a bad phone or email", async () => {
    assert.equal((await request(ctx.app).post("/api/leads/create").send({ name: "A" })).status, 400);
    assert.equal((await request(ctx.app).post("/api/leads/create").send({ name: "A", phone: "12345" })).status, 400);
    assert.equal((await request(ctx.app).post("/api/leads/create").send({ name: "A", phone: "9876543210", email: "nope" })).status, 400);
  });
  test("201 and the lead is stored", async () => {
    const res = await request(ctx.app).post("/api/leads/create").send({ name: "Audit Lead", phone: "9876543210", email: "a@b.co", contactSource: "audit-test" });
    assert.equal(res.status, 201);
    assert.equal(await mongoose.connection.collection("leads").countDocuments({ phone: "9876543210" }), 1);
  });
});

describe("dev:local seedMyLearning additions", () => {
  test("bell notices, one in-app reminder and four due flashcards; idempotent", async () => {
    const { seedDev, DEMO } = await import("../../scripts/seedDev.js");
    const { seedParentDemo } = await import("../../scripts/seedParentDemo.js");
    const { seedMyLearning } = await import("../../scripts/seedMyLearning.js");
    await seedDev();
    await seedParentDemo();
    const first = await seedMyLearning();
    const again = await seedMyLearning();
    assert.equal(first.notifications, 5);
    assert.equal(first.flashcards, 4);
    assert.deepEqual(again, first);
    const db = mongoose.connection.db;
    const student = DEMO.users[0]._id;
    assert.equal(await db.collection("inbox_notifications").countDocuments({ userId: student }), 3);
    assert.equal(await db.collection("reminder_logs").countDocuments({ user_id: student, channel: "in_app", status: "sent" }), 1);
    assert.equal(await db.collection("flashcards").countDocuments({ userId: student, nextReviewAt: { $lte: new Date() } }), 4);
    const T = bearer(await legacyToken(await db.collection("users").findOne({ _id: student })));
    const bell = await request(ctx.app).get("/api/notifications").set(T);
    assert.equal(bell.status, 200);
    assert.equal(bell.body.data.unread, 2);
    const cards = await request(ctx.app).get("/api/flashcards/today").set(T);
    assert.equal(cards.status, 200);
  });
});

describe("/api/watch-history (old Continue watching)", () => {
  test("401 / 400 guards, then save → list → delete one → clear", async () => {
    const u = await createUser({ name: "History Kid", first_name: "History" });
    const H = bearer(await legacyToken(u));
    const profile_id = String(new mongoose.Types.ObjectId());
    const [m1, m2] = [new mongoose.Types.ObjectId(), new mongoose.Types.ObjectId()].map(String);
    assert.equal((await request(ctx.app).get("/api/watch-history").query({ profile_id })).status, 401);
    assert.equal((await request(ctx.app).get("/api/watch-history").set(H)).status, 400);
    assert.equal((await request(ctx.app).post("/api/watch-history/progress").set(H).send({ profile_id })).status, 400);
    for (const media_id of [m1, m2]) {
      const saved = await request(ctx.app).post("/api/watch-history/progress").set(H).send({ profile_id, media_id, watched_duration: 120, video_duration: 600, play_time: 120, title: "Lesson" });
      assert.equal(saved.status, 200);
    }
    const ids = async () => (await request(ctx.app).get("/api/watch-history").set(H).query({ profile_id, watch_type: "continue_watch", is_promo: "true" })).body.response.data.map((r) => String(r.media_id));
    assert.deepEqual((await ids()).sort(), [m1, m2].sort());
    assert.equal((await request(ctx.app).delete(`/api/watch-history/${m1}`).set(H).send({ profile_id })).status, 200);
    assert.deepEqual(await ids(), [m2]);
    assert.equal((await request(ctx.app).delete("/api/watch-history/clear").set(H).send({ profile_id })).status, 200);
    assert.deepEqual(await ids(), []);
  });
});
