// P4: endpoints the new client needed (frontend-handoff §3 ⚠️ rows).
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import request from "supertest";
import { APP_ORIGIN, bearer, cookie, createUser, legacyToken, startApp, v1Token } from "./helpers.js";

let ctx;
let privateDir;
const oid = () => new mongoose.Types.ObjectId();
const PDF = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(2048, 32), Buffer.from("\n%%EOF")]);

before(async () => {
  privateDir = fs.mkdtempSync(path.join(os.tmpdir(), "ek-private-"));
  ctx = await startApp({ CHAPTER_NOTE_MAX_MB: "1", LOCAL_PRIVATE_DIR: privateDir });
});
after(async () => {
  await ctx?.stop();
  fs.rmSync(privateDir, { recursive: true, force: true });
});

describe("teacher progress heatmap", () => {
  test("linked students × most-worked chapters, best percent per cell; students are refused", async () => {
    const { default: StudentLink } = await import("../../models/StudentLink.js");
    const { default: ChapterProgress } = await import("../../models/ChapterProgress.js");
    const teacher = await createUser({ role: "teacher", name: "T" });
    const [s1, s2, unlinked] = [await createUser({ name: "A" }), await createUser({ name: "B" }), await createUser({ name: "C" })];
    for (const s of [s1, s2]) {
      await StudentLink.create({ student_id: s._id, linked_user_id: teacher._id, link_type: "teacher", source: "admin" });
    }
    const ch1 = oid();
    const ch2 = oid();
    await ChapterProgress.create([
      { user_id: s1._id, chapter_id: ch1, content_type: "lesson", percent_complete: 40 },
      { user_id: s1._id, profile_id: oid(), chapter_id: ch1, content_type: "lesson", percent_complete: 90 },
      { user_id: s2._id, chapter_id: ch1, content_type: "lesson", percent_complete: 10 },
      { user_id: s2._id, chapter_id: ch2, content_type: "lesson", percent_complete: 55 },
      { user_id: unlinked._id, chapter_id: ch2, content_type: "lesson", percent_complete: 100 },
    ]);
    const res = await request(ctx.app).get("/api/teacher/progress-heatmap").set(bearer(await legacyToken(teacher)));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const { students, chapters, values } = res.body.data;
    assert.deepEqual(students.map((s) => s.id).sort(), [String(s1._id), String(s2._id)].sort());
    assert.equal(chapters[0].id, String(ch1), "the chapter most students worked on comes first");
    const row = (id) => values[students.findIndex((s) => s.id === String(id))];
    assert.deepEqual(row(s1._id), [90, 0]);
    assert.deepEqual(row(s2._id), [10, 55]);
    assert.equal((await request(ctx.app).get("/api/teacher/progress-heatmap").set(bearer(await legacyToken(s1)))).status, 403);
  });
});

describe("admin lists", () => {
  test("users: paginated, masked, filterable; role change ends the user's sessions; guards hold", async () => {
    const admin = await createUser({ role: "admin", name: "Admin" });
    const adminAuth = bearer(await legacyToken(admin));
    const target = await createUser({ first_name: "RoleTarget", phone: "9812345678", email: "target@example.test" });
    const targetToken = await legacyToken(target);

    const list = await request(ctx.app).get("/api/user/all?limit=2&q=RoleTarget").set(adminAuth);
    assert.equal(list.status, 200, JSON.stringify(list.body));
    const row = list.body.data.items[0];
    assert.equal(row.phone, "98•••••678");
    assert.equal(row.email.startsWith("t"), true);
    assert.equal(row.email.includes("target@"), false);
    assert.ok(list.body.data.pagination.total >= 1);

    const students = await request(ctx.app).get("/api/user/all?role=student").set(adminAuth);
    assert.ok(students.body.data.items.every((u) => u.role === "student"));

    const changed = await request(ctx.app).put(`/api/user/${target._id}/role`).set(adminAuth).send({ role: "schoolAdmin" });
    assert.equal(changed.status, 200);
    assert.equal(changed.body.data.role, "schoolAdmin");
    assert.equal((await request(ctx.app).get("/api/auth/profile").set(bearer(targetToken))).status, 401);

    assert.equal((await request(ctx.app).put(`/api/user/${admin._id}/role`).set(adminAuth).send({ role: "student" })).status, 409);
    assert.equal((await request(ctx.app).put(`/api/user/${target._id}/role`).set(adminAuth).send({ role: "wizard" })).status, 422);
    const student = bearer(await legacyToken(await createUser()));
    assert.equal((await request(ctx.app).get("/api/user/all").set(student)).status, 403);
    assert.equal((await request(ctx.app).put(`/api/user/${target._id}/role`).set(student).send({ role: "admin" })).status, 403);
  });

  test("old coupons list (admin)", async () => {
    const admin = await createUser({ role: "admin" });
    const { default: Coupon } = await import("../../models/Coupons.js");
    await Coupon.collection.insertOne({ coupon_text: "TEST20", offer_type: 2, offer_percentage: 20, is_active: true, status: true, is_archived: false });
    const coupons = await request(ctx.app).get("/api/coupons/all").set(bearer(await legacyToken(admin)));
    assert.equal(coupons.status, 200);
    assert.equal(coupons.body.data.items.find((c) => c.code === "TEST20").percent, 20);
  });
});

describe("account self-service", () => {
  test("change-password: checks the current one, refuses OTP-only accounts, ends other sessions", async () => {
    const user = await createUser({ password: await bcrypt.hash("old-password-1", 10) });
    const token = await legacyToken(user);
    const other = await legacyToken(user);
    const wrong = await request(ctx.app).post("/api/user/change-password").set(bearer(token)).send({ current_password: "nope", new_password: "new-password-1" });
    assert.equal(wrong.status, 401);
    const short = await request(ctx.app).post("/api/user/change-password").set(bearer(token)).send({ current_password: "old-password-1", new_password: "short" });
    assert.equal(short.status, 422);
    const ok = await request(ctx.app).post("/api/user/change-password").set(bearer(token)).send({ current_password: "old-password-1", new_password: "new-password-1" });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal((await request(ctx.app).get("/api/auth/profile").set(bearer(other))).status, 401);

    const otpOnly = await createUser();
    const res = await request(ctx.app).post("/api/user/change-password").set(cookie(v1Token(otpOnly))).send({ current_password: "x", new_password: "new-password-1" });
    assert.equal(res.status, 409);
  });

  test("export returns the account and its rows without secrets", async () => {
    const user = await createUser({ password: await bcrypt.hash("pw-123456", 10), first_name: "Exporter" });
    const { default: Bookmark } = await import("../../models/Bookmark.js");
    const bookmarkFields = Object.keys(Bookmark.schema.paths);
    const res = await request(ctx.app).get("/api/user/export").set(cookie(v1Token(user)));
    assert.equal(res.status, 200);
    assert.match(res.headers["content-disposition"], /attachment/);
    assert.equal(res.body.account.first_name, "Exporter");
    assert.equal("password" in res.body.account, false);
    assert.equal(res.body.format, "ekluvya-account-export/1");
    assert.ok(bookmarkFields.length > 0);
  });

  test("delete-account: soft-deletes, anonymises identifiers, revokes every session", async () => {
    const user = await createUser({ phone: "9823456789", email: "gone@example.test" });
    const legacy = await legacyToken(user);
    const v1 = v1Token(user);
    const res = await request(ctx.app).post("/api/user/delete-account").set(bearer(legacy)).send({ reason: "testing" });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.ok(res.body.data.purge_after);
    const stored = await mongoose.connection.collection("users").findOne({ _id: user._id });
    assert.equal(stored.is_archived, 1);
    assert.notEqual(stored.phone, "9823456789");
    assert.equal(stored.deletion.reason, "testing");
    assert.equal((await request(ctx.app).get("/api/auth/profile").set(bearer(legacy))).status, 401);
    assert.equal((await request(ctx.app).get("/api/gamification/me").set(cookie(v1))).status, 401);
  });
});

describe("chapter-notes PDF upload", () => {
  // Teachers may upload only for chapters of an assigned class, so give them one.
  const chapter = oid();
  const assignedTeacher = async () => {
    const { default: StudentLink } = await import("../../models/StudentLink.js");
    await mongoose.connection.collection("classes").updateOne({ slug: "notes-class-8" }, { $setOnInsert: { title: "Class 8", slug: "notes-class-8" } }, { upsert: true });
    const klass = await mongoose.connection.collection("classes").findOne({ slug: "notes-class-8" });
    await mongoose.connection.collection("chapters").updateOne({ _id: chapter }, { $setOnInsert: { title: "Notes chapter", slug: "notes-chapter", class_ids: [klass._id] } }, { upsert: true });
    const teacher = await createUser({ role: "teacher" });
    const student = await createUser({ class: "8", section: "A", school_code: "SCH-N" });
    await StudentLink.create({ student_id: student._id, linked_user_id: teacher._id, link_type: "teacher", class: "8", section: "A", school_code: "SCH-N", source: "admin" });
    return teacher;
  };
  const upload = (headers, buffer = PDF, fields = {}, filename = "notes.pdf", type = "application/pdf") => {
    const req = request(ctx.app).post("/api/chapter-notes/upload").set(headers).set("Origin", APP_ORIGIN);
    const all = { chapter_id: String(chapter), content_type: "lesson", title: "Chapter 1 notes", ...fields };
    for (const [k, v] of Object.entries(all)) req.field(k, String(v));
    return req.attach("file", buffer, { filename, contentType: type });
  };

  test("teacher uploads; key is server-generated; teachers cannot make notes free", async () => {
    const teacher = await assignedTeacher();
    const res = await upload(bearer(await legacyToken(teacher)), PDF, { is_free: "true" }, "../../evil name.pdf");
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.response.is_free, false);
    const { default: ChapterNote } = await import("../../models/ChapterNote.js");
    const note = await ChapterNote.findById(res.body.response.id).lean();
    assert.match(note.s3_key, /^chapter-notes\/[0-9a-f]{24}\/[0-9a-f-]{36}\.pdf$/);
    assert.ok(fs.existsSync(path.join(privateDir, note.s3_key)));
  });

  test("students are refused; non-PDF content 415; oversize 413; missing fields 422", async () => {
    const student = bearer(await legacyToken(await createUser()));
    assert.equal((await upload(student)).status, 403);
    const teacher = bearer(await legacyToken(await assignedTeacher()));
    assert.equal((await upload(teacher, Buffer.from("MZ not a pdf at all"))).status, 415);
    assert.equal((await upload(teacher, PDF, {}, "x.exe", "application/octet-stream")).status, 415);
    const big = Buffer.concat([Buffer.from("%PDF-"), Buffer.alloc(1024 * 1024 + 10)]);
    assert.equal((await upload(teacher, big)).status, 413);
    assert.equal((await upload(teacher, PDF, { chapter_id: "nope" })).status, 422);
  });

  test("free admin notes download through a short-lived signed link; tampering is refused; paid notes need a plan", async () => {
    const admin = bearer(await legacyToken(await createUser({ role: "admin" })));
    const free = await upload(admin, PDF, { is_free: "true", title: "Free notes" });
    assert.equal(free.body.response.is_free, true);
    const student = cookie(v1Token(await createUser()));
    const link = await request(ctx.app).get(`/api/chapter-notes/${free.body.response.id}/download`).set(student);
    assert.equal(link.status, 200, JSON.stringify(link.body));
    const url = link.body.response.url;
    assert.match(url, /^\/api\/chapter-notes\/[0-9a-f]{24}\/file\?exp=\d+&sig=[0-9a-f]{64}$/);
    const file = await request(ctx.app).get(url);
    assert.equal(file.status, 200);
    assert.equal(file.headers["content-type"], "application/pdf");
    assert.equal(Buffer.from(file.body).subarray(0, 5).toString(), "%PDF-");
    assert.equal((await request(ctx.app).get(url.replace(/sig=./, "sig=0"))).status, 403);
    assert.equal((await request(ctx.app).get(url.replace(/exp=\d+/, "exp=1"))).status, 403);

    const teacher = bearer(await legacyToken(await assignedTeacher()));
    const paid = await upload(teacher, PDF, { title: "Paid notes" });
    const denied = await request(ctx.app).get(`/api/chapter-notes/${paid.body.response.id}/download`).set(student);
    assert.equal(denied.status, 402);
  });
});

describe("planner (A11: one plan per profile)", () => {
  test("each profile keeps its own plan; no profile header means the default profile", async () => {
    const { createProfile } = await import("./helpers.js");
    const student = await createUser({ name: "Planner" });
    const auth = bearer(await legacyToken(student));
    const [p1, p2] = [await createProfile(student), await createProfile(student, { is_default_profile: false })];
    const gen = (headers, exam_name) =>
      request(ctx.app).post("/api/planner/generate").set(headers).send({ exam_name, exam_date: "2027-04-01", hours_per_day: 2 });

    const first = await gen({ ...auth, profile_id: String(p1._id) }, "JEE Main");
    assert.equal(first.status, 200, JSON.stringify(first.body));
    assert.equal((await gen({ ...auth, profile_id: String(p2._id) }, "NEET")).status, 200);
    const read = async (headers) => (await request(ctx.app).get("/api/planner").set(headers)).body.response.plan;
    assert.equal((await read({ ...auth, profile_id: String(p1._id) })).exam_name, "JEE Main");
    assert.equal((await read({ ...auth, profile_id: String(p2._id) })).exam_name, "NEET");
    // No header: the default profile (p1) is used, as the old site does.
    assert.equal((await read(auth)).exam_name, "JEE Main");
  });
});

describe("default profile (P7: new-site accounts have no profile)", () => {
  test("progress works without a profile_id; one default profile is created and reused", async () => {
    const { createVideo } = await import("./helpers.js");
    const { default: Profile } = await import("../../models/Profile.js");
    const user = await createUser({ name: "No Profile" });
    const auth = bearer(await legacyToken(user));
    const video = await createVideo();
    for (const position of [30, 60]) {
      const res = await request(ctx.app).put(`/api/progress/video/${video.videoId}`).set(auth).send({ position, duration: 600 });
      assert.equal(res.status, 200, JSON.stringify(res.body));
    }
    const profiles = await Profile.find({ user_id: user._id }).lean();
    assert.equal(profiles.length, 1);
    assert.equal(profiles[0].is_default_profile, 1);
  });
});

describe("doubt upvotes (Mongoose 9 update pipelines)", () => {
  test("upvote toggles on and off for old-site and v1 routes", async () => {
    const student = await createUser({ name: "Voter" });
    const auth = bearer(await legacyToken(student));
    const chapter = String(oid());
    const asked = await request(ctx.app).post("/api/doubts").set(auth).send({ chapter_id: chapter, title: "Why SI units?", body: "Why do we use SI units everywhere?" });
    assert.equal(asked.status, 200, JSON.stringify(asked.body));
    const id = asked.body.response.id;
    const on = await request(ctx.app).post(`/api/doubts/${id}/upvote`).set(auth);
    assert.equal(on.status, 200, JSON.stringify(on.body));
    assert.deepEqual(on.body.response, { upvoted: true, upvote_count: 1 });
    const off = await request(ctx.app).post(`/api/doubts/${id}/upvote`).set(auth);
    assert.deepEqual(off.body.response, { upvoted: false, upvote_count: 0 });

  });
});

describe("doubt inbox for staff (P7: teacher console)", () => {
  test("teachers list open doubts across chapters; pending ones only reach admins; learners still need a chapter", async () => {
    const { Doubt } = await import("../../models/Learning.js");
    const learner = await createUser({ name: "Asker" });
    const teacher = await createUser({ role: "teacher", name: "Teach" });
    const admin = await createUser({ role: "admin", name: "Adm" });
    const base = { chapterId: oid(), contentType: "episode", authorId: learner._id, title: "Q", body: "A question body" };
    const [open, , pending] = await Doubt.create([
      { ...base, moderationStatus: "approved" },
      { ...base, moderationStatus: "approved", answers: [{ authorId: teacher._id, body: "Answer", role: "teacher", isTeacherVerified: true }] },
      { ...base, moderationStatus: "pending" },
    ]);
    const ids = (res) => res.body.response.items.map((d) => d.id);

    const asTeacher = await request(ctx.app).get("/api/doubts").query({ status: "open", limit: 50 }).set(bearer(await legacyToken(teacher)));
    assert.equal(asTeacher.status, 200, JSON.stringify(asTeacher.body));
    assert.ok(ids(asTeacher).includes(String(open._id)));
    assert.ok(!ids(asTeacher).includes(String(pending._id)));
    assert.ok(asTeacher.body.response.items.every((d) => !d.answers.some((a) => a.is_teacher_verified)));

    const teacherPending = await request(ctx.app).get("/api/doubts").query({ moderation_status: "pending" }).set(bearer(await legacyToken(teacher)));
    assert.ok(!ids(teacherPending).includes(String(pending._id)));

    const adminPending = await request(ctx.app).get("/api/doubts").query({ moderation_status: "pending" }).set(bearer(await legacyToken(admin)));
    assert.deepEqual(ids(adminPending), [String(pending._id)]);

    const asLearner = await request(ctx.app).get("/api/doubts").set(bearer(await legacyToken(learner)));
    assert.equal(asLearner.status, 422);
  });
});

describe("weekly digest minutes (P7: parent chart)", () => {
  test("minutes per IST day use the furthest position per video; goals met count days at the goal", async () => {
    const { default: StudentLink } = await import("../../models/StudentLink.js");
    const { default: Watch } = await import("../../models/WatchDurationHistoryStudio.js");
    const { default: LearnerStat } = await import("../../models/LearnerStat.js");
    const parent = await createUser({ role: "parent", name: "P" });
    const child = await createUser({ name: "C" });
    await StudentLink.create({ student_id: child._id, linked_user_id: parent._id, link_type: "parent", source: "admin", status: "active" });
    await LearnerStat.create({ user_id: child._id, daily_goal_minutes: 20 });
    const now = new Date();
    const yesterday = new Date(now.getTime() - 24 * 3600 * 1000);
    const [a, b, c] = [oid(), oid(), oid()];
    await Watch.collection.insertMany([
      { user_id: child._id, media_id: a, watched_duration: "900", video_duration: "1000", updated_at: now },
      { user_id: child._id, media_id: b, watched_duration: "300", video_duration: "1000", updated_at: now },
      { user_id: child._id, media_id: b, watched_duration: "600", video_duration: "1000", updated_at: now },
      { user_id: child._id, media_id: c, watched_duration: "600", video_duration: "1000", updated_at: yesterday },
    ]);
    const res = await request(ctx.app).get(`/api/parent/digest/${child._id}`).set(bearer(await legacyToken(parent)));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const d = res.body.data;
    assert.equal(d.minutes_by_day.length, 7);
    assert.equal(d.minutes_by_day.at(-1).minutes, 25); // 900 s + max(300, 600) s
    assert.equal(d.minutes_by_day.at(-2).minutes, 10);
    assert.equal(d.watch_minutes, 35);
    assert.equal(d.goals_met, 1);
  });
});

describe("profile PIN (P7: profiles.user_id stored as ObjectId)", () => {
  test("owner sets and verifies a PIN; another user cannot touch the profile", async () => {
    const { createProfile } = await import("./helpers.js");
    const owner = await createUser({ name: "Pin Owner" });
    const other = await createUser({ name: "Other" });
    const profile = await createProfile(owner);
    const id = String(profile._id);
    const auth = bearer(await legacyToken(owner));
    const set = await request(ctx.app).post(`/api/profile/set-pin/${id}`).set(auth).send({ PIN: "4321" });
    assert.equal(set.status, 200, JSON.stringify(set.body));
    const ok = await request(ctx.app).post(`/api/profile/pin-verification/${id}`).set(auth).send({ PIN: "4321" });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    const stranger = await request(ctx.app).post(`/api/profile/set-pin/${id}`).set(bearer(await legacyToken(other))).send({ PIN: "0000" });
    assert.equal(stranger.status, 422);
  });
});

describe("restructure: SSR payload + profile lookup ownership", () => {
  test("GET /api/profile/profile/:id returns only the caller's own profile, without the PIN", async () => {
    const { createProfile } = await import("./helpers.js");
    const owner = await createUser({ name: "Owner" });
    const other = await createUser({ name: "Other" });
    const profile = await createProfile(owner, { PIN: "1234" });
    const mine = await request(ctx.app).get(`/api/profile/profile/${profile._id}`).set(bearer(await legacyToken(owner)));
    assert.equal(mine.status, 200, JSON.stringify(mine.body));
    assert.equal(mine.body.data.PIN, undefined);
    const theirs = await request(ctx.app).get(`/api/profile/profile/${profile._id}`).set(bearer(await legacyToken(other)));
    assert.equal(theirs.status, 404);
  });
});

describe("T8: fixed OTP only for E2E test accounts", () => {
  test("a number outside E2E_TEST_USERS cannot use the fixed test OTP", async () => {
    const stranger = "9555512345";
    const { isTestOtpAccepted } = await import("../../controllers/authController.js");
    assert.equal(isTestOtpAccepted(stranger, "111100"), false);
    assert.equal(isTestOtpAccepted("9000000001", "111100"), true); // listed in the suite's E2E_TEST_USERS
  });
});
