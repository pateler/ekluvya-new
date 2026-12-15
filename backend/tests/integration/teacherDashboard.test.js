// Teacher dashboard API: assignment-based access, privacy, authoring ownership and the AI validator.
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import fs from "node:fs";
import path from "node:path";
import mongoose from "mongoose";
import request from "supertest";
import { APP_ORIGIN, bearer, createUser, legacyToken, startApp } from "./helpers.js";

let ctx;
let privateDir;
const w = {}; // the world: two teachers with one class each
const oid = () => new mongoose.Types.ObjectId();
const db = (name) => mongoose.connection.collection(name);
const call = (method, url, auth) => request(ctx.app)[method](url).set(auth).set("Origin", APP_ORIGIN);

async function classWith(klass, size, school) {
  const { default: StudentLink } = await import("../../models/StudentLink.js");
  const { default: ExamResult } = await import("../../models/ExamResult.js");
  const teacher = await createUser({ role: "teacher", name: `Teacher ${klass}`, first_name: "Ravi", last_name: "Kumar" });
  const students = [];
  for (let i = 0; i < size; i += 1) {
    const student = await createUser({ name: `Kid${i} Zed`, first_name: `Kid${i}`, last_name: "Zed", class: klass, section: "A", school_code: school });
    await StudentLink.create({ student_id: student._id, linked_user_id: teacher._id, link_type: "teacher", source: "admin", school_code: school, class: klass, section: "A" });
    await ExamResult.create({
      userId: student._id, studentName: `Kid${i}`, examClass: klass, subject: "Maths", chapter: "Algebra",
      totalQuestions: 10, attempted: 10, unattempted: 0, correct: 5 + (i % 5), wrong: 5 - (i % 5), percentage: 50 + (i % 5) * 10, score: 5,
    });
    students.push(student);
  }
  const classId = oid();
  const chapterId = oid();
  const videoId = oid();
  const subjectId = oid();
  await db("classes").insertOne({ _id: classId, title: `Class ${klass}`, slug: `c-${klass}` });
  await db("subjects").insertOne({ _id: subjectId, title: "Maths", slug: `maths-${klass}` });
  await db("chapters").insertOne({ _id: chapterId, title: `Algebra ${klass}`, slug: `alg-${klass}`, class_ids: [classId], subject_ids: [subjectId] });
  await db("masterdetails").insertOne({ _id: videoId, chapter: chapterId, title: "Intro", video_duration: "00:10:00", status: 1 });
  return { teacher, students, auth: bearer(await legacyToken(teacher)), chapterId: String(chapterId), videoId: String(videoId) };
}

before(async () => {
  privateDir = fs.mkdtempSync(path.join(os.tmpdir(), "ek-teacher-"));
  ctx = await startApp({ LOCAL_PRIVATE_DIR: privateDir, RATE_LIMIT_WRITE_PER_MIN: "1000", RATE_LIMIT_AI_PER_MIN: "1000" });
  w.a = await classWith("8", 6, "SCH-A");
  w.b = await classWith("9", 3, "SCH-B");
});
after(async () => {
  await ctx.stop();
  fs.rmSync(privateDir, { recursive: true, force: true });
});

const classKey = async (auth) => (await call("get", "/api/teacher/overview", auth)).body.data.selected;
const checkBody = (video_id, extra = {}) => ({
  video_id, trigger_type: "timestamp", trigger_sec: 60, prompt: "What is x?", options: ["1", "2"], correct_answer: "2", explanation: "Because.", ...extra,
});

describe("teacher access", () => {
  test("overview lists only my class, with an allow-list of student fields and no contact details", async () => {
    const res = await call("get", "/api/teacher/overview", w.a.auth);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const data = res.body.data;
    assert.equal(data.classes.length, 1);
    assert.equal(data.students.length, 6);
    assert.equal(data.students.every((s) => /^Kid\d Z$/.test(s.name)), true);
    assert.doesNotMatch(JSON.stringify(res.body), /phone|email|studentIds|password/);
    assert.equal(data.sample, false);
  });

  test("another teacher's class and students are 404; parents and students are 403", async () => {
    const otherKey = await classKey(w.b.auth);
    assert.equal((await call("get", `/api/teacher/overview?class=${encodeURIComponent(otherKey)}`, w.a.auth)).status, 404);
    assert.equal((await call("get", `/api/teacher/class-summary?class=${encodeURIComponent(otherKey)}`, w.a.auth)).status, 404);
    const stranger = String(w.b.students[0]._id);
    for (const part of ["overview", "ai-summary"]) {
      assert.equal((await call("get", `/api/teacher/students/${stranger}/${part}`, w.a.auth)).status, 404);
    }
    for (const role of ["student", "parent"]) {
      const auth = bearer(await legacyToken(await createUser({ role })));
      for (const url of ["overview", "doubts", "quick-checks", "live", "notes", "feedback", "content", "class-summary"]) {
        assert.equal((await call("get", `/api/teacher/${url}`, auth)).status, 403, `${role} ${url}`);
      }
    }
  });

  test("student detail has no private data and compares with the class only at 5 or more", async () => {
    const student = w.a.students[0];
    await db("bookmarks").insertOne({ user_id: student._id, note: "PRIVATE-NOTE" });
    await db("tutormessages").insertOne({ userId: student._id, text: "PRIVATE-CHAT" });
    const res = await call("get", `/api/teacher/students/${student._id}/overview`, w.a.auth);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.doesNotMatch(JSON.stringify(res.body), /PRIVATE-|phone|email|Kid1/);
    assert.equal(typeof res.body.data.subjects[0].class_average, "number");
    const small = await call("get", `/api/teacher/students/${w.b.students[0]._id}/overview`, w.b.auth);
    assert.equal(small.body.data.subjects[0].class_average, null);
  });

  test("the class analysis is cached for the week and names only students of the class", async () => {
    const first = await call("get", "/api/teacher/class-summary", w.a.auth);
    assert.equal(first.status, 200, JSON.stringify(first.body));
    const again = await call("get", "/api/teacher/class-summary", w.a.auth);
    assert.equal(again.body.data.summary.generated_at, first.body.data.summary.generated_at);
    assert.doesNotMatch(JSON.stringify(first.body), /Teacher|phone/);
    assert.ok(first.body.data.summary.weak.every((row) => row.students.every((s) => /^Kid\d Z$/.test(s.name))));
  });
});

describe("authoring ownership", () => {
  test("quick checks: only my videos, time within the video, only the author edits", async () => {
    assert.equal((await call("post", "/api/teacher/quick-checks", w.a.auth).send(checkBody(w.b.videoId))).status, 403);
    assert.equal((await call("post", "/api/teacher/quick-checks", w.a.auth).send(checkBody(w.a.videoId, { trigger_sec: 6000 }))).status, 422);
    assert.equal((await call("post", "/api/teacher/quick-checks", w.a.auth).send(checkBody(w.a.videoId, { correct_answer: "3" }))).status, 422);
    const made = await call("post", "/api/teacher/quick-checks", w.a.auth).send(checkBody(w.a.videoId));
    assert.equal(made.status, 200, JSON.stringify(made.body));
    const { id } = made.body.data;
    assert.equal((await call("delete", `/api/teacher/quick-checks/${id}`, w.b.auth)).status, 404);
    assert.equal((await call("delete", `/api/quick-checks/${id}`, w.b.auth)).status, 404);
    const listed = await call("get", "/api/teacher/quick-checks", w.a.auth);
    assert.equal(listed.body.data.items[0].correct_answer, "2");
    assert.equal((await call("get", "/api/teacher/quick-checks", w.b.auth)).body.data.items.length, 0);
    const student = bearer(await legacyToken(w.a.students[0]));
    const seen = await call("get", `/api/quick-checks/video/${w.a.videoId}`, student);
    assert.doesNotMatch(JSON.stringify(seen.body), /correct_?answer|explanation/i);
  });

  test("live sessions belong to their teacher", async () => {
    const body = { title: "Doubt hour", class_key: await classKey(w.a.auth), scheduled_at: new Date(Date.now() + 86400000).toISOString(), duration_min: 40, join_url: "https://meet.example/a" };
    assert.equal((await call("post", "/api/teacher/live", w.b.auth).send(body)).status, 404);
    const made = await call("post", "/api/teacher/live", w.a.auth).send(body);
    assert.equal(made.status, 200, JSON.stringify(made.body));
    const list = await call("get", "/api/teacher/live", w.a.auth);
    assert.equal(list.body.data.items[0].registrations, 0);
    assert.equal(list.body.data.reminders, "off");
    assert.equal((await call("post", `/api/teacher/live/${made.body.data.id}/cancel`, w.b.auth)).status, 404);
    assert.equal((await call("post", `/api/live/${made.body.data.id}/cancel`, w.b.auth)).status, 404);
    assert.equal((await call("post", `/api/teacher/live/${made.body.data.id}/cancel`, w.a.auth)).status, 200);
  });

  test("notes: upload only to my chapters; preview, replace and soft delete are mine alone", async () => {
    const pdf = Buffer.from("%PDF-1.4 test");
    const upload = (auth, chapter_id) =>
      call("post", "/api/chapter-notes/upload", auth)
        .field("chapter_id", chapter_id).field("content_type", "lesson").field("title", "Algebra notes")
        .attach("file", pdf, { filename: "n.pdf", contentType: "application/pdf" });
    assert.equal((await upload(w.a.auth, w.b.chapterId)).status, 403);
    const made = await upload(w.a.auth, w.a.chapterId);
    assert.equal(made.status, 200, JSON.stringify(made.body));
    const { id } = made.body.response;
    for (const [method, url] of [["get", `${id}/download`], ["delete", id]]) {
      assert.equal((await call(method, `/api/teacher/notes/${url}`, w.b.auth)).status, 404);
    }
    const link = await call("get", `/api/teacher/notes/${id}/download`, w.a.auth);
    assert.equal(link.status, 200, JSON.stringify(link.body));
    const swapped = await call("put", `/api/teacher/notes/${id}/file`, w.a.auth).attach("file", pdf, { filename: "v2.pdf", contentType: "application/pdf" });
    assert.equal(swapped.status, 200, JSON.stringify(swapped.body));
    assert.equal((await call("delete", `/api/teacher/notes/${swapped.body.data.id}`, w.a.auth)).status, 200);
    assert.equal(await db("chapter_notes").countDocuments({ _id: { $in: [new mongoose.Types.ObjectId(id), new mongoose.Types.ObjectId(swapped.body.data.id)] }, is_archived: true }), 2);
  });

  test("doubts: only my students'; answer, verify and flag for review", async () => {
    const { Doubt } = await import("../../models/Learning.js");
    const doubt = await Doubt.create({
      chapterId: w.a.chapterId, authorId: w.a.students[0]._id, title: "Why is x two?", body: "Please explain the step.",
      answers: [{ authorId: w.a.students[1]._id, role: "student", body: "Subtract two from both sides." }],
    });
    assert.equal((await call("get", "/api/teacher/doubts", w.b.auth)).body.data.items.length, 0);
    assert.equal((await call("post", `/api/teacher/doubts/${doubt._id}/answers`, w.b.auth).send({ body: "Not mine to answer" })).status, 404);
    const open = await call("get", "/api/teacher/doubts?status=unanswered", w.a.auth);
    assert.equal(open.body.data.items.length, 1);
    const verified = await call("put", `/api/teacher/doubts/${doubt._id}/verify`, w.a.auth).send({ answer_id: String(doubt.answers[0]._id) });
    assert.equal(verified.body.data.answers[0].is_teacher_verified, true);
    const answered = await call("post", `/api/teacher/doubts/${doubt._id}/answers`, w.a.auth).send({ body: "Yes, that is right." });
    assert.equal(answered.body.data.answers.length, 2);
    const flagged = await call("post", `/api/teacher/doubts/${doubt._id}/flag`, w.a.auth).send({ reason: "Needs a second look" });
    assert.equal(flagged.body.data.moderation_status, "pending");
  });

  test("feedback shows moderated text and first name with initial only", async () => {
    const { default: Rating } = await import("../../models/Rating.js");
    await Rating.create({ user_id: w.a.students[0]._id, master_details_id: w.a.videoId, rating_points: 5, feed_back: "Very clear lesson" });
    await Rating.create({ user_id: w.a.students[1]._id, master_details_id: w.a.videoId, rating_points: 3, feed_back: "call me on 9812345678" });
    const res = await call("get", "/api/teacher/feedback", w.a.auth);
    assert.equal(res.body.data.count, 2);
    assert.equal(res.body.data.average, 4);
    assert.deepEqual(res.body.data.reviews.map((r) => [r.name, r.text]), [["Kid0 Z", "Very clear lesson"]]);
    assert.equal((await call("get", "/api/teacher/feedback", w.b.auth)).body.data.count, 0);
  });
});

describe("dashboard routes: allow-list, audit, validation", () => {
  const settle = () => new Promise((r) => setTimeout(r, 50));
  test("every reply is free of forbidden keys; student views are audited", async () => {
    const { findForbidden } = await import("../../lib/fieldAllowList.js");
    const { default: AccessAudit } = await import("../../models/AccessAudit.js");
    const student = w.a.students[0];
    for (const path of ["/api/teacher/overview", `/api/teacher/students/${student._id}/overview`, `/api/teacher/students/${student._id}/ai-summary`, "/api/teacher/content", "/api/teacher/doubts", "/api/teacher/quick-checks", "/api/teacher/live", "/api/teacher/notes", "/api/teacher/feedback"]) {
      const res = await call("get", path, w.a.auth);
      assert.equal(res.status, 200, path);
      assert.deepEqual(findForbidden(res.body.data), [], path);
    }
    await settle();
    assert.ok(await AccessAudit.exists({ action: "teacher_view_student", targetId: String(student._id), actorId: w.a.teacher._id }));
    assert.ok(await AccessAudit.exists({ action: "teacher_read_student_ai", targetId: String(student._id) }));
  });
  test("malformed ids and unknown languages are rejected; non-https or disallowed meeting hosts too", async () => {
    assert.equal((await call("get", "/api/teacher/students/xyz/overview", w.a.auth)).status, 422);
    assert.equal((await call("get", "/api/teacher/class-summary?lang=fr", w.a.auth)).status, 422);
    const key = await classKey(w.a.auth);
    const body = { title: "Revision", class_key: key, scheduled_at: new Date(Date.now() + 86400000).toISOString(), duration_min: 30, join_url: "https://meet.example.org/x" };
    process.env.LIVE_JOIN_HOSTS = "zoom.us";
    try {
      assert.equal((await call("post", "/api/teacher/live", w.a.auth).send(body)).status, 422);
    } finally {
      delete process.env.LIVE_JOIN_HOSTS;
    }
  });
});

describe("live session reminders", () => {
  test("one in-app reminder per registered learner, once per session, only inside the lead window", async () => {
    const { LiveSession } = await import("../../models/Learning.js");
    const { default: LiveRegistration } = await import("../../models/LiveRegistration.js");
    const { default: Notification } = await import("../../models/Notification.js");
    const { runLiveReminderScan } = await import("../../services/liveService.js");
    const now = new Date();
    const soon = await LiveSession.create({ title: "Soon", facultyName: "Ravi K", scheduledAt: new Date(now.getTime() + 10 * 60000), joinUrl: "https://meet.example.org/a" });
    const later = await LiveSession.create({ title: "Later", facultyName: "Ravi K", scheduledAt: new Date(now.getTime() + 5 * 3600000), joinUrl: "https://meet.example.org/b" });
    const cancelled = await LiveSession.create({ title: "Off", facultyName: "Ravi K", scheduledAt: new Date(now.getTime() + 5 * 60000), joinUrl: "https://meet.example.org/c", isCancelled: true });
    const [s1, s2] = w.a.students;
    for (const session of [soon, later, cancelled]) await LiveRegistration.create({ session_id: session._id, user_id: s1._id });
    await LiveRegistration.create({ session_id: soon._id, user_id: s2._id, status: "cancelled" });
    assert.deepEqual(await runLiveReminderScan(now), { sessions: 1, notified: 1 });
    assert.deepEqual(await runLiveReminderScan(now), { sessions: 0, notified: 0 });
    assert.equal(await Notification.countDocuments({ type: "live_reminder", userId: s1._id }), 1);
    assert.equal(await Notification.countDocuments({ type: "live_reminder", userId: s2._id }), 0);
  });
});
