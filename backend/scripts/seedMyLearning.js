// My Learning sample data for the LOCAL throwaway database only (dev:local), after seedDev. Refuses non-local DBs.
// The demo student (9000000001, class 8, IIT JEE Foundation) gets 12 chapters of OLD-shape content (Maths + Science,
// one Ekluvya series each, published), watch history (including one video watched four times: the reference
// screens' 400% case, which must show 1 of 1 = 100%), 3 saved videos, 2 notes, a streak, a goal, a saved study plan,
// badges, DPDP consent + a study group with 3 sample classmates, 5 class-8 live classes and 2 finished practice tests.
// Rows the student sees in lists carry isSample: true; dev:local sets MY_LEARNING_SAMPLE_LABELS=true so they show
// "(SAMPLE)". Idempotent (fixed ids + upserts).
import mongoose from "mongoose";
import { assertLocalMongo } from "../lib/localDb.js";
import { addDays, istDay } from "../lib/istDay.js";
import { DEMO } from "./seedDev.js";
import { clearCatalogCache } from "../services/myLearning/catalog.js";
import { completeItem, createPlan, updatePlan } from "../services/planner/plannerService.js";
import { BADGES } from "./seedBadges.js";
import { currentWeek } from "../services/portalFacts.js";

const id = (hex) => new mongoose.Types.ObjectId(hex.padStart(24, "0"));
const live = { is_active: true, is_archived: false };

export const ML_DEMO = {
  science: id("e10301"),
  ekluvya: DEMO.providers[0]._id,
  chapters: [
    // [hex, subject, order, title, episode minutes...]
    ["e10401", "maths", 1, "Sets and Numbers", [9, 12]],
    ["e10402", "maths", 2, "Integers and Rational Numbers", [11, 14]],
    ["e10403", "maths", 4, "Exponents and Powers", [13]],
    ["e10404", "maths", 5, "Algebraic Expressions", [10, 12, 9]],
    ["e10405", "maths", 6, "Linear Equations in One Variable", [12, 15]],
    ["e10406", "maths", 7, "Ratio and Proportion", [8, 10]],
    ["e10407", "maths", 8, "Percentage and Its Applications", [14]],
    ["e10408", "maths", 9, "Lines and Angles", [9, 11]],
    ["e10409", "science", 1, "Measurement and Dimensions", [9, 13]],
    ["e10410", "science", 2, "Force and Laws of Motion", [12, 14, 10]],
    ["e10411", "science", 3, "Work Power Energy", [15, 12]],
  ],
};

const epId = (c, e) => id(`e108${c}${e}`);
const seriesId = (c) => id(`e107${c}`);

export async function seedMyLearning(now = new Date()) {
  assertLocalMongo(process.env.MONGO_URI, { label: "seed:my-learning" });
  const db = mongoose.connection.db;
  const up = (col, doc) => {
    const { _id, ...rest } = doc;
    return db.collection(col).updateOne({ _id }, { $set: rest }, { upsert: true });
  };
  const student = DEMO.users[0]._id;
  const profile = await db.collection("profiles").findOne({ user_id: student, is_default_profile: 1 });
  const profileId = profile?._id ?? null;

  await up("subjects", { _id: ML_DEMO.science, title: "Science", slug: "science-8", order: 2, course_ids: [DEMO.course], class_ids: [DEMO.class8], ...live, created_at: now, updated_at: now });
  const episodes = [];
  for (const [c, [hex, subj, order, title, mins]] of ML_DEMO.chapters.entries()) {
    const chapter = id(hex);
    const subject = subj === "maths" ? DEMO.maths : ML_DEMO.science;
    await up("chapters", { _id: chapter, title, slug: `ml-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`, order, chapter_order: order, course_ids: [DEMO.course], class_ids: [DEMO.class8], subject_ids: [subject], ...live, created_at: now, updated_at: now });
    await up("masterdetails", {
      _id: seriesId(c),
      title: `Ekluvya: ${title}`,
      sho_type: 2,
      chapter,
      course: DEMO.course,
      classes: DEMO.class8,
      subject,
      channels: ML_DEMO.ekluvya,
      is_subscription: true,
      is_active: 1,
      is_archived: 0,
      is_published: 1,
      status: 1,
      order: 1,
      created_at: now,
      updated_at: now,
    });
    for (const [e, m] of mins.entries()) {
      const _id = epId(c, e);
      episodes.push({ _id, chapter, minutes: m, c, e });
      await up("shoseriesepisodes", {
        _id,
        master_details_id: seriesId(c),
        studio_id: ML_DEMO.ekluvya,
        title: `${title}: part ${e + 1}`,
        slug: `ml-${c}-${e}`,
        description: `${title}, part ${e + 1}. Class 8, Ekluvya.`,
        video_duration: `00:${String(m).padStart(2, "0")}:00`,
        hls_playlist_url: `https://cdn.example.invalid/ml/${c}-${e}/master.m3u8`,
        thumbnail_list: [],
        episode_index: e + 1,
        order: e + 1,
        monetization: e === 0 ? 5 : 8,
        is_subscription: e !== 0,
        status: 1,
        is_active: true,
        is_archived: false,
        is_published: true,
        created_at: now,
        updated_at: now,
      });
    }
  }

  // Watch history (old collection, per profile). [chapterIndex, episodeIndex, fraction watched, days ago, repeats]
  const watched = [
    [2, 0, 1, 0, 4], // Exponents and Powers: ONE video, watched four times -> 1 of 1, 100% (not 400%)
    [6, 0, 1, 1, 3], // Percentage: one video, three events -> 100%
    [0, 0, 1, 2, 1],
    [0, 1, 0.35, 0, 1], // Sets part 2 paused at 35%
    [3, 0, 1, 3, 1],
    [3, 1, 0.6, 1, 1], // Algebra part 2 paused
    [8, 0, 0.27, 0, 1], // Measurement paused
    [9, 0, 1, 4, 2],
  ];
  await db.collection("watchdurationhistorystudios").deleteMany({ user_id: student, isSample: true });
  for (const [c, e, frac, ago, repeats] of watched) {
    const ep = episodes.find((x) => x.c === c && x.e === e);
    for (let r = 0; r < repeats; r += 1) {
      await db.collection("watchdurationhistorystudios").insertOne({
        user_id: student,
        profile_id: profileId,
        media_id: ep._id,
        master_details_id: seriesId(c),
        sho_type: "2",
        watched_duration: String(Math.round(ep.minutes * 60 * frac)),
        video_duration: String(ep.minutes * 60),
        title: `part ${e + 1}`,
        is_latest_watch: r === repeats - 1,
        isSample: true,
        created_at: new Date(now.getTime() - ago * 86_400_000 - r * 60_000),
        updated_at: new Date(now.getTime() - ago * 86_400_000 - r * 60_000),
      });
    }
  }

  // My List: 3 saved videos (old watch-later shape + F7 fields) and 2 notes (F6).
  const saved = [
    [1, 0],
    [8, 0],
    [4, 1],
  ];
  for (const [i, [c, e]] of saved.entries()) {
    const ep = episodes.find((x) => x.c === c && x.e === e);
    await up("bookmarks", {
      _id: id(`e10b0${i}`),
      user_id: student,
      profile_id: profileId,
      kind: "video",
      sho_type: 2,
      episode_id: ep._id,
      master_details_id: seriesId(c),
      title: `${ML_DEMO.chapters[c][3]}: part ${e + 1}`,
      is_watch_later: 1,
      isSample: true,
      created_at: new Date(now.getTime() - i * 3_600_000),
      updated_at: now,
    });
  }
  const notes = [
    [8, 0, 125, "Units and their symbols\nLength is measured in metres (m), mass in kilograms (kg) and time in seconds (s). Derived units combine these."],
    [2, 0, 312, "Laws of exponents\na^m x a^n = a^(m+n). Dividing powers subtracts the exponents, and a^0 = 1 for any non-zero a."],
  ];
  for (const [i, [c, e, at, content]] of notes.entries()) {
    const ep = episodes.find((x) => x.c === c && x.e === e);
    await up("videonotes", { _id: id(`e10f0${i}`), userId: student, profileId, lessonId: ep._id, chapterId: id(ML_DEMO.chapters[c][0]), contentType: "episode", timestampSec: at, content, isSample: true, createdAt: now, updatedAt: now });
  }

  // Streak + goal (F2 stats; today: 2 videos of a 5-video goal).
  const today = istDay(now);
  await db.collection("learner_stats").updateOne(
    { user_id: student, profile_id: profileId },
    {
      $set: {
        xp: 1240,
        current_streak: 4,
        longest_streak: 14,
        last_active_day: today,
        daily_goal_minutes: 20,
        daily_goal_videos: 5,
        today: { day: today, minutes: 34, videos_completed: 2, checks_answered: 3, goal_met: true },
        goals_met_total: 14,
        videos_completed_total: 34,
        checks_correct_total: 2,
        updated_at: now,
      },
      $setOnInsert: { created_at: now },
    },
    { upsert: true },
  );
  // A weak topic (F11) so "Prioritise my weak topics" and next-best have something to use.
  await db.collection("topic_mastery").updateOne(
    { user_id: student, profile_id: profileId, topic: "Linear equations" },
    { $set: { subject: "Mathematics", chapter_id: id(ML_DEMO.chapters[4][0]), attempts: 6, correct: 2, mastery: 0.33, last_attempt_at: new Date(`${addDays(today, -2)}T10:00:00Z`) } },
    { upsert: true },
  );
  // A saved, primary study plan (B3) built by the real planner service; one item already done today.
  clearCatalogCache();
  await db.collection("learner_study_plans").deleteMany({ user_id: student, isSample: true });
  const owner = { user_id: student, profile_id: profileId };
  const draft = await createPlan(
    owner,
    {
      examDate: addDays(today, 30),
      hoursPerDay: 1.5,
      studyDays: [1, 2, 3, 4, 5, 6],
      courseRef: String(DEMO.course),
      classRef: String(DEMO.class8),
      scopeType: "syllabus",
      subjectRefs: [],
      chapterRefs: [],
      options: { startToday: true, prioritiseWeak: true, revisionDays: 2, speedFactor: 1 },
    },
    "Half-yearly exams",
  );
  await db.collection("learner_study_plans").updateOne({ _id: new mongoose.Types.ObjectId(draft.id) }, { $set: { isSample: true } });
  const plan = await updatePlan(owner, draft.id, { saved: true });
  const first = plan.today.sessions[0];
  const item = first?.items.find((i) => i.type !== "video");
  if (item) await completeItem(owner, plan.id, first.sessionId, item.itemId);

  // B4 badges: the F2 catalogue (same rows as scripts/seedBadges.js) and three earned badges.
  for (const b of BADGES) await db.collection("badges").updateOne({ code: b.code }, { $set: { ...b, is_active: true } }, { upsert: true });
  for (const [i, code] of ["videos_1", "streak_3", "goals_5"].entries()) {
    await db.collection("user_badges").updateOne(
      { user_id: student, profile_id: profileId, badge_code: code },
      { $setOnInsert: { user_id: student, profile_id: profileId, badge_code: code, earned_at: new Date(`${addDays(today, -20 + i * 6)}T09:00:00Z`) } },
      { upsert: true },
    );
  }

  // B5 study group: DPDP guardian consent for the demo student, three sample classmates, two of them on the leaderboard.
  await db.collection("users").updateOne({ _id: student }, { $set: { dpdp_consent: { given: true, by: "guardian", at: now, isSample: true } } });
  const mates = [["e10c01", "Priya", "Mehta", 1580], ["e10c02", "Rahul", "Verma", 960], ["e10c03", "Sneha", "Iyer", 0]];
  for (const [hex, first, last] of mates) {
    await up("users", { _id: id(hex), role: "student", first_name: first, last_name: last, name: `${first} ${last}`, class: "8", is_active: 1, is_archived: 0, isSample: true, created_at: now, updated_at: now });
  }
  for (const [hex, , , xp] of mates.filter((m) => m[3] > 0)) {
    await db.collection("learner_stats").updateOne({ user_id: id(hex), profile_id: null }, { $set: { xp, current_streak: 2, last_active_day: today } }, { upsert: true });
  }
  for (const [userId, name] of [[student, "Ananya"], [id("e10c01"), "Priya"], [id("e10c02"), "Rahul"]]) {
    const pid = userId === student ? profileId : null;
    await db.collection("leaderboard_opt_ins").updateOne({ user_id: userId, profile_id: pid }, { $set: { opted_in: true, scope: "global", display_name: name, opted_in_at: now } }, { upsert: true });
  }
  await up("studygroups", { _id: id("e10d01"), name: "Class 8 Maths circle", classSlug: "class-8", inviteCode: "MATHS8AB", memberIds: [student, ...mates.map((m) => id(m[0]))], ownerId: student, maxMembers: 30, isArchived: false, isSample: true, createdAt: new Date(now.getTime() - 9 * 86_400_000), updatedAt: now });

  // B6 live classes for class 8: one opening in 8 minutes (registered, so Join shows), one live now, two finished.
  const liveRows = [
    ["e10e01", 8, 45, "Quadratic Equations: doubt clearing", "Anita R", "Maths", true],
    ["e10e02", -15, 60, "Force and motion, solved examples", "Kiran S", "Science", false],
    ["e10e03", 3 * 24 * 60, 45, "Exponents and powers revision", "Anita R", "Maths", false],
    ["e10e04", -2 * 24 * 60, 45, "Integers: practice hour", "Anita R", "Maths", true],
    ["e10e05", -6 * 24 * 60, 60, "Measurement and units", "Kiran S", "Science", false],
  ];
  for (const [hex, inMin, durationMin, title, facultyName, subject, registered] of liveRows) {
    await up("livesessions", { _id: id(hex), title, description: "Bring one question from the chapter.", facultyName, subject, className: "8", scheduledAt: new Date(now.getTime() + inMin * 60_000), durationMin, joinUrl: "https://meet.example.com/sample-class", isCancelled: false, isSample: true, createdAt: now, updatedAt: now });
    if (registered) {
      await db.collection("live_registrations").updateOne({ session_id: id(hex), user_id: student, profile_id: profileId }, { $set: { status: "registered" }, $setOnInsert: { created_at: now } }, { upsert: true });
    }
  }

  // B7 reports: two finished practice tests (the old /report/:id source).
  const tests = [["e10f11", 3, 78, 14, 3, 1], ["e10f12", 10, 62, 11, 5, 2]];
  for (const [hex, ago, pct, correct, wrong, skipped] of tests) {
    await up("assessments", { _id: id(hex), userId: student, isRegisteredUser: true, uniqueUsername: `ml-sample-${hex}`, status: "completed", exam: "FOUNDATION", userName: "Ananya", userClass: "8", subjects: ["Maths"], scorePct: pct, correct, wrong, skipped, answers: [], assessmentType: "practice", isSample: true, createdAt: new Date(now.getTime() - ago * 86_400_000) });
  }
  // Audit 2026-12-14 (dev:local only, like everything above): header-bell notices, one F3 in-app reminder, and four
  // flashcards due today in the student's deck (/app/revise).
  const minsAgo = (m) => new Date(now.getTime() - m * 60_000);
  const parent = id("de1001"); // PARENT_DEMO.parent
  const notices = [
    ["e10a01", student, "doubt_answered", { title: "Why is (-2) squared positive?" }, "/doubts", null, 40],
    ["e10a02", student, "live_reminder", { title: "Quadratic Equations: doubt clearing", at: new Date(now.getTime() + 8 * 60_000).toISOString() }, "/live", null, 5],
    ["e10a03", student, "doubt_verified", { title: "Area of a trapezium" }, "/doubts", minsAgo(20 * 60), 24 * 60],
    ["e10a04", parent, "digest_ready", { name: "Aarav", week: currentWeek(now) }, "/parent", null, 90],
    ["e10a05", parent, "child_linked", { name: "Diya" }, "/parent", minsAgo(2 * 24 * 60), 3 * 24 * 60],
  ];
  for (const [hex, userId, type, params, link, readAt, ago] of notices) {
    await up("inbox_notifications", { _id: id(hex), userId, type, titleKey: `notif.${type}.title`, bodyKey: `notif.${type}.body`, params, link, readAt, createdAt: minsAgo(ago) });
  }
  await db.collection("reminder_logs").updateOne(
    { user_id: student, profile_id: profileId, day: istDay(now) },
    { $set: { channel: "in_app", status: "sent", reason: "sample" }, $setOnInsert: { created_at: minsAgo(15), updated_at: now } },
    { upsert: true },
  );
  const cards = [
    [ML_DEMO.chapters[0][0], "What is a set?", "A well-defined collection of distinct objects, written in curly brackets, e.g. {1, 2, 3}."],
    [ML_DEMO.chapters[0][0], "Is 0 a natural number?", "No. Natural numbers start at 1; whole numbers are 0, 1, 2, 3, ..."],
    [ML_DEMO.chapters[1][0], "What is a rational number?", "A number that can be written as p/q, where p and q are integers and q is not 0."],
    [ML_DEMO.chapters[1][0], "What is (-3) × (-4)?", "12. The product of two negative integers is positive."],
  ];
  const chapterSlugs = new Map((await db.collection("chapters").find({ _id: { $in: cards.map((c) => id(c[0])) } }).project({ slug: 1 }).toArray()).map((c) => [String(c._id), c.slug]));
  for (const [i, [hex, front, back]] of cards.entries()) {
    await up("flashcards", { _id: id(`e10a1${i}`), userId: student, profileId, chapterSlug: chapterSlugs.get(String(id(hex))), front, back, sourceType: "summary", nextReviewAt: minsAgo(60), easeFactor: 2.5, intervalDays: 1, repetitions: 0, lapses: 0, isSample: true, createdAt: now, updatedAt: now });
  }
  return {
    notifications: notices.length,
    reminders: 1,
    flashcards: cards.length,
    chapters: ML_DEMO.chapters.length,
    episodes: episodes.length,
    watchRows: watched.reduce((n, w) => n + w[4], 0),
    saved: saved.length,
    notes: notes.length,
    plan: { sessions: plan.sessionsTotal, items: plan.itemsTotal, status: plan.totals.status },
    badges: BADGES.length,
    group: { members: mates.length + 1 },
    live: liveRows.length,
    tests: tests.length,
  };
}
