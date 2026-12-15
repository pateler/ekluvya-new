// My Learning study planner (MY-LEARNING-API.md §3): auth, validation, ownership, draft → saved, one source of truth
// for counts, idempotent completion, player-derived video completion, re-planning, and the old F13 routes untouched.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import mongoose from "mongoose";
import request from "supertest";
import { bearer, createProfile, createUser, legacyToken, startApp } from "./helpers.js";
import { addDays, istDay } from "../../lib/istDay.js";

const oid = () => new mongoose.Types.ObjectId();
let ctx;
let a;
let b;
let studentA;
let profileA;
const cat = { course: oid(), cls: oid(), cls2: oid(), subject: oid(), subject2: oid(), ch: [oid(), oid(), oid(), oid()], series: [oid(), oid(), oid()], eps: [oid(), oid(), oid(), oid(), oid()] };
const today = istDay();

const req = (method, path, auth, body) => {
  const r = request(ctx.app)[method](path).set(auth);
  return body === undefined ? r : r.send(body);
};
const out = (res) => res.body.response;
const input = (over = {}) => ({
  examDate: addDays(today, 15),
  hoursPerDay: 1,
  studyDays: [1, 2, 3, 4, 5, 6, 7],
  courseRef: String(cat.course),
  classRef: String(cat.cls),
  scopeType: "syllabus",
  options: { startToday: true, revisionDays: 2 },
  ...over,
});
const allSessions = async (auth, plan) => {
  const seen = new Map();
  for (let week = plan.week.start, n = 0; week && n < 10; n += 1) {
    const view = out(await req("get", `/api/planner/plans/${plan.id}?week=${week}`, auth));
    for (const d of view.week.days) for (const s of d.sessions) seen.set(s.sessionId, s);
    week = view.week.next;
  }
  return [...seen.values()];
};

before(async () => {
  ctx = await startApp();
  studentA = await createUser({ name: "Asha" });
  const studentB = await createUser({ name: "Bala" });
  a = bearer(await legacyToken(studentA));
  b = bearer(await legacyToken(studentB));
  profileA = (await createProfile(studentA, { first_name: "Asha" }))._id;
  const db = mongoose.connection;
  const live = { is_active: true, is_archived: false };
  await db.collection("courses").insertOne({ _id: cat.course, title: "IIT Foundation", slug: "iitf", ...live });
  await db.collection("classes").insertMany([
    { _id: cat.cls, title: "9", slug: "c9", order: 9, course_ids: [cat.course], ...live },
    { _id: cat.cls2, title: "10", slug: "c10", order: 10, course_ids: [cat.course], ...live }, // no videos → disabled
  ]);
  await db.collection("subjects").insertMany([
    { _id: cat.subject, title: "Mathematics", slug: "maths", order: 1, course_ids: [cat.course], class_ids: [cat.cls], ...live },
    { _id: cat.subject2, title: "Science", slug: "sci", order: 2, course_ids: [cat.course], class_ids: [cat.cls], ...live },
  ]);
  const chap = (i, n, subject, title) => ({ _id: cat.ch[i], title, slug: `ch${i}`, chapter_order: n, subject_ids: [subject], class_ids: [cat.cls], course_ids: [cat.course], ...live });
  await db.collection("chapters").insertMany([
    chap(0, 1, cat.subject, "Sets"),
    chap(1, 2, cat.subject, "Integers"),
    chap(2, 1, cat.subject2, "Motion"),
    chap(3, 3, cat.subject, "Empty chapter"), // no videos: never planned
  ]);
  const series = { sho_type: 2, is_active: 1, is_archived: 0, is_published: 1, course: cat.course, classes: cat.cls };
  await db.collection("masterdetails").insertMany([
    { _id: cat.series[0], title: "Sets", chapter: cat.ch[0], subject: cat.subject, ...series },
    { _id: cat.series[1], title: "Integers", chapter: cat.ch[1], subject: cat.subject, ...series },
    { _id: cat.series[2], title: "Motion", chapter: cat.ch[2], subject: cat.subject2, ...series },
  ]);
  const ep = (i, master, title, dur = "00:20:00") => ({ _id: cat.eps[i], master_details_id: master, title, slug: `e${i}`, video_duration: dur, episode_index: i, is_active: true, is_archived: false, is_published: true });
  await db.collection("shoseriesepisodes").insertMany([
    ep(0, cat.series[0], "Sets 1"),
    ep(1, cat.series[0], "Sets 2"),
    ep(2, cat.series[1], "Integers 1", "00:30:00"),
    ep(3, cat.series[2], "Motion 1"),
    ep(4, cat.series[2], "Motion 2", "garbage"), // unusable duration → fallback minutes
  ]);
});
after(() => ctx?.stop());

describe("planner auth and the old F13 router", () => {
  test("401 without a token, 403 for other roles, old GET /api/planner still answers", async () => {
    assert.equal((await request(ctx.app).get("/api/planner/options")).status, 401);
    const parent = bearer(await legacyToken(await createUser({ role: "parent" })));
    assert.equal((await req("get", "/api/planner/plans", parent)).status, 403);
    assert.equal((await req("post", "/api/planner/preview", parent, input())).status, 403);
    const old = await req("get", "/api/planner", a);
    assert.equal(old.status, 200, "F13 GET / is untouched");
  });
});

describe("options", () => {
  test("courses, classes (disabled without videos), subjects and chapters with minutes", async () => {
    const res = await req("get", `/api/planner/options?courseRef=${cat.course}&classRef=${cat.cls}`, a);
    assert.equal(res.status, 200);
    const o = out(res);
    assert.ok(o.courses.some((c) => c.courseRef === String(cat.course) && c.level === "school" && c.classCount === 2));
    assert.deepEqual(o.classes.map((c) => [c.title, c.disabled]), [["9", false], ["10", true]]);
    assert.deepEqual(o.subjects.map((s) => [s.title, s.chapterCount]), [["Mathematics", 2], ["Science", 1]]);
    assert.deepEqual(o.chapters.map((c) => [c.title, c.videoCount, c.minutes.total]), [["Sets", 2, 65], ["Integers", 1, 55], ["Motion", 2, 55]]);
    assert.equal(o.limits.maxHours, 8);
    const filtered = out(await req("get", `/api/planner/options?courseRef=${cat.course}&classRef=${cat.cls}&subjectRefs=${cat.subject2}`, a));
    assert.deepEqual(filtered.chapters.map((c) => c.title), ["Motion"]);
  });
});

describe("preview and validation", () => {
  test("on track: counts from one definition, no fixes, nothing stored", async () => {
    const res = await req("post", "/api/planner/preview", a, input());
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const p = out(res);
    assert.equal(p.chaptersChosen, 3);
    assert.equal(p.chaptersScheduled + p.chaptersOverflow, p.chaptersChosen);
    assert.equal(p.itemsTotal, 2 + 2 + 1 + 2 + 2 + 2 + 3, "videos + flashcards + practice per chapter, + 3 revision items");
    assert.equal(p.status, "on_track");
    assert.deepEqual(p.fixes, []);
    assert.equal(p.startDate, today);
    assert.equal(await mongoose.connection.collection("learner_study_plans").countDocuments(), 0);
  });

  test("not enough: fixes carry apply + effect; applying one changes the result as promised", async () => {
    const tight = input({ examDate: addDays(today, 2), hoursPerDay: 0.5, options: { startToday: true, revisionDays: 0 } });
    const p = out(await req("post", "/api/planner/preview", a, tight));
    assert.equal(p.status, "not_enough");
    assert.ok(p.chaptersOverflow > 0 && p.chaptersOverflow <= p.chaptersChosen);
    const add = p.fixes.find((f) => f.type === "add_hour");
    assert.deepEqual(add.apply, { hoursPerDay: 1.5 });
    const again = out(await req("post", "/api/planner/preview", a, { ...tight, ...add.apply }));
    assert.equal(again.status, add.effect.status);
    assert.equal(again.chaptersScheduled, add.effect.chaptersScheduled);
    const move = p.fixes.find((f) => f.type === "move_exam");
    const moved = out(await req("post", "/api/planner/preview", a, { ...tight, ...move.apply }));
    assert.equal(moved.status, move.effect.status);
    assert.notEqual(moved.status, "not_enough");
  });

  test("422 names the field", async () => {
    const bad = [
      [{ hoursPerDay: 0.7 }, /hoursPerDay/],
      [{ hoursPerDay: 9 }, /./],
      [{ examDate: today }, /examDate/],
      [{ examDate: addDays(today, 400) }, /examDate/],
      [{ studyDays: [1, 1] }, /studyDays/],
      [{ studyDays: [] }, /./],
      [{ scopeType: "subjects", subjectRefs: [] }, /subjectRefs/],
      [{ scopeType: "chapters", chapterRefs: ["nope"] }, /./],
      [{ options: { speedFactor: 3 } }, /speedFactor/],
      [{ courseRef: String(oid()) }, /courseRef/],
      [{ scopeType: "subjects", subjectRefs: [String(oid())] }, /subjectRefs/],
    ];
    for (const [patch, msg] of bad) {
      const res = await req("post", "/api/planner/preview", a, input(patch));
      assert.equal(res.status, 422, JSON.stringify(patch));
      assert.match(res.body.message, msg, JSON.stringify(patch));
    }
  });
});

describe("plans", () => {
  let plan;

  test("create = unsaved draft (7-day expiry), not listed; save names it, lists it and makes it primary", async () => {
    const res = await req("post", "/api/planner/plans", { ...a, profile_id: String(profileA) }, input());
    assert.equal(res.status, 200, JSON.stringify(res.body));
    plan = out(res);
    assert.equal(plan.saved, false);
    assert.ok(Date.parse(plan.draftExpiresAt) > Date.now() + 6 * 86_400_000);
    assert.equal(out(await req("get", "/api/planner/plans", { ...a, profile_id: String(profileA) })).items.length, 0);

    const saved = out(await req("put", `/api/planner/plans/${plan.id}`, { ...a, profile_id: String(profileA) }, { saved: true, name: "Board exam" }));
    assert.equal(saved.saved, true);
    assert.equal(saved.primary, true);
    assert.equal(saved.draftExpiresAt, null);
    const list = out(await req("get", "/api/planner/plans", { ...a, profile_id: String(profileA) }));
    assert.deepEqual(list.items.map((p) => [p.name, p.primary]), [["Board exam", true]]);
    assert.equal(list.pagination.total, 1);
  });

  const A = () => ({ ...a, profile_id: String(profileA) });

  test("one source of truth: summary counts = the sessions the week view shows", async () => {
    const view = out(await req("get", `/api/planner/plans/${plan.id}`, A()));
    const sessions = await allSessions(A(), view);
    assert.equal(view.sessionsTotal, sessions.length);
    assert.equal(view.itemsTotal, sessions.reduce((n, s) => n + s.itemsTotal, 0));
    assert.equal(view.chaptersChosen, 3);
    assert.equal(view.today.date, today);
    assert.equal(view.week.days.length, 7);
    assert.ok(view.today.sessions.length > 0, "startToday puts work on today");
    assert.equal(view.week.prev, null, "nothing before the first week");
  });

  test("409 when a saved plan name is taken (case-insensitive)", async () => {
    const other = out(await req("post", "/api/planner/plans", A(), input()));
    const res = await req("put", `/api/planner/plans/${other.id}`, A(), { saved: true, name: "board EXAM" });
    assert.equal(res.status, 409);
    assert.equal((await req("put", `/api/planner/plans/${other.id}`, A(), { saved: true, name: "Revision plan" })).status, 200);
  });

  test("complete is idempotent; session and plan counts move once", async () => {
    const view = out(await req("get", `/api/planner/plans/${plan.id}`, A()));
    const s = view.today.sessions[0];
    const item = s.items.find((i) => i.type !== "video");
    const path = `/api/planner/plans/${plan.id}/sessions/${s.sessionId}/items/${item.itemId}/complete`;
    const first = out(await req("post", path, A()));
    assert.equal(first.item.state, "done");
    assert.equal(first.plan.itemsDone, view.itemsDone + 1);
    const second = out(await req("post", path, A()));
    assert.equal(second.item.doneAt, first.item.doneAt);
    assert.equal(second.plan.itemsDone, first.plan.itemsDone);
    assert.equal((await req("post", `/api/planner/plans/${plan.id}/sessions/${s.sessionId}/items/v-${"0".repeat(24)}/complete`, A())).status, 404);
    assert.equal((await req("post", `/api/planner/plans/${plan.id}/sessions/bad/items/${item.itemId}/complete`, A())).status, 422);
  });

  test("a video watched to 90% in the player counts as done without a call", async () => {
    const view = out(await req("get", `/api/planner/plans/${plan.id}`, A()));
    const video = view.today.sessions.flatMap((s) => s.items).find((i) => i.type === "video" && i.state === "todo");
    const { default: Watch } = await import("../../models/WatchDurationHistoryStudio.js");
    await Watch.collection.insertOne({ user_id: studentA._id, profile_id: profileA, media_id: new mongoose.Types.ObjectId(video.ref), watched_duration: "1150", video_duration: "1200", updated_at: new Date() });
    const after = out(await req("get", `/api/planner/plans/${plan.id}`, A()));
    const again = after.today.sessions.flatMap((s) => s.items).find((i) => i.itemId === video.itemId);
    assert.equal(again.state, "done");
    assert.equal(after.itemsDone, view.itemsDone + 1);
  });

  test("another student gets 404 for every plan route", async () => {
    for (const [m, p] of [
      ["get", `/api/planner/plans/${plan.id}`],
      ["put", `/api/planner/plans/${plan.id}`],
      ["post", `/api/planner/plans/${plan.id}/pause`],
      ["post", `/api/planner/plans/${plan.id}/duplicate`],
      ["delete", `/api/planner/plans/${plan.id}`],
    ]) {
      const res = await req(m, p, b, m === "put" ? { name: "Mine now" } : undefined);
      assert.equal(res.status, 404, `${m} ${p}`);
    }
    assert.equal(out(await req("get", "/api/planner/plans", b)).items.length, 0);
  });

  test("missed work: reschedule moves it to today on, keeps done items where they were", async () => {
    // Move the plan two days into the past (as if the student skipped two days).
    const coll = mongoose.connection.collection("learner_study_plans");
    const doc = await coll.findOne({ _id: new mongoose.Types.ObjectId(plan.id) });
    const shift = (d) => addDays(d, -2);
    const schedule = doc.schedule.map((d) => ({ ...d, date: shift(d.date), sessions: d.sessions.map((s) => ({ ...s, sessionId: `${shift(d.date).replace(/-/g, "")}-${s.sessionId.split("-")[1]}` })) }));
    await coll.updateOne({ _id: doc._id }, { $set: { schedule, startDate: shift(doc.startDate) } });
    const before = out(await req("get", `/api/planner/plans/${plan.id}`, A()));
    assert.ok(before.missedItems > 0);
    const doneBefore = before.itemsDone;
    const res = await req("post", `/api/planner/plans/${plan.id}/reschedule`, A());
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const afterView = out(res);
    assert.equal(afterView.missedItems, 0);
    assert.equal(afterView.itemsDone, doneBefore, "done items kept");
    assert.equal(afterView.chaptersChosen, 3);
    const sessions = await allSessions(A(), afterView);
    assert.equal(new Set(sessions.map((s) => s.sessionId)).size, sessions.length, "session ids stay unique");
  });

  test("edit input re-plans from today, keeping done items", async () => {
    const before = out(await req("get", `/api/planner/plans/${plan.id}`, A()));
    const res = await req("put", `/api/planner/plans/${plan.id}`, A(), { input: input({ hoursPerDay: 2, scopeType: "subjects", subjectRefs: [String(cat.subject)] }) });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const v = out(res);
    assert.equal(v.hoursPerDay, 2);
    assert.equal(v.scopeType, "subjects");
    assert.equal(v.itemsDone, before.itemsDone);
    assert.equal(v.chaptersChosen, 2);
  });

  test("pause / resume / duplicate / primary / delete (primary passes on)", async () => {
    assert.equal(out(await req("post", `/api/planner/plans/${plan.id}/pause`, A())).status, "paused");
    assert.equal((await req("post", `/api/planner/plans/${plan.id}/pause`, A())).status, 422);
    assert.equal(out(await req("post", `/api/planner/plans/${plan.id}/resume`, A())).status, "active");
    const copy = out(await req("post", `/api/planner/plans/${plan.id}/duplicate`, A()));
    assert.equal(copy.name, "Board exam (copy)");
    assert.equal(copy.itemsDone, 1, "only the video already watched in the player");
    const copy2 = out(await req("post", `/api/planner/plans/${plan.id}/duplicate`, A()));
    assert.equal(copy2.name, "Board exam (copy 2)");
    assert.equal(out(await req("post", `/api/planner/plans/${copy.id}/primary`, A())).primary, true);
    const list = out(await req("get", "/api/planner/plans", A())).items;
    assert.equal(list.filter((p) => p.primary).length, 1);
    assert.equal(list[0].id, copy.id, "primary first");
    assert.deepEqual(out(await req("delete", `/api/planner/plans/${copy.id}`, A())), { id: copy.id, deleted: true });
    const left = out(await req("get", "/api/planner/plans", A())).items;
    assert.equal(left.filter((p) => p.primary).length, 1, "another plan became primary");
    assert.equal((await req("get", `/api/planner/plans/${copy.id}`, A())).status, 404);
  });
});

describe("plan limit", () => {
  test("preview answers 429 over the per-user plan limit", async () => {
    process.env.PORTAL_LIMITS_ENFORCE = "true";
    process.env.PORTAL_LIMIT_PLAN = "2";
    try {
      const u = bearer(await legacyToken(await createUser({ name: "Limit" })));
      const codes = [];
      for (let i = 0; i < 3; i += 1) codes.push((await req("post", "/api/planner/preview", u, input())).status);
      assert.deepEqual(codes, [200, 200, 429]);
    } finally {
      delete process.env.PORTAL_LIMITS_ENFORCE;
      delete process.env.PORTAL_LIMIT_PLAN;
    }
  });
});
