// Sample family for reviewing the parent dashboard, LOCAL throwaway database only.
// Parent 9000000012 with two linked children marked is_sample (the dashboard shows a "Demo data" badge).
// Catalogue rows are inactive and archived so they never appear on the course screens.
import mongoose from "mongoose";
import { addDays, istDay } from "../lib/istDay.js";
import { assertLocalMongo } from "../lib/localDb.js";

const id = (hex) => new mongoose.Types.ObjectId(hex.padStart(24, "0"));

export const PARENT_DEMO = {
  parent: { _id: id("de1001"), phone: "9000000012", role: "parent", first_name: "Meera", last_name: "K" },
  children: [
    { _id: id("de1002"), first_name: "Aarav", last_name: "K", class: "7", school_code: "EKL-DEMO" },
    { _id: id("de1003"), first_name: "Diya", last_name: "K", class: "5", school_code: "EKL-SMALL" },
  ],
};

const CHAPTERS = [
  ["Physics", "Mathematical Tools", 100, 0.92],
  ["Physics", "Newton's Laws of Motion", 100, 0.82],
  ["Physics", "Measurement and Dimensions", 70, 0.68],
  ["Physics", "Kinematics - 1D", 60, 0.62],
  ["Physics", "Friction", 45, 0.4],
  ["Mathematics", "Sets and Numbers", 75, 0.7],
  ["Mathematics", "Integers and Rational Numbers", 62, 0.6],
  ["Mathematics", "Fractions and Decimals", 48, 0.45],
  ["Chemistry", "Matter and Its States", 40, 0.42],
  ["Chemistry", "Atoms and Molecules", 22, null],
];
// [days ago, subject, chapter, correct out of 10]
const EXAMS = [
  [27, "Physics", "Measurement and Dimensions", 6],
  [21, "Physics", "Kinematics - 1D", 6],
  [15, "Physics", "Newton's Laws of Motion", 8],
  [9, "Mathematics", "Sets and Numbers", 7],
  [3, "Physics", "Mathematical Tools", 9],
  [0, "Chemistry", "Matter and Its States", 5],
];
// Minutes by days ago; the gaps leave 21 active days in the last 30.
const REST_DAYS = new Set([5, 7, 9, 12, 14, 18, 21, 25, 28]);
const MINUTES = [45, 70, 30, 55, 35, 40, 25];

async function upsert(collection, _id, fields) {
  await mongoose.connection.collection(collection).updateOne({ _id }, { $set: fields }, { upsert: true });
}

export async function seedParentDemo(now = new Date()) {
  assertLocalMongo(process.env.MONGO_URI, { label: "seed:parent-demo" });
  const db = mongoose.connection.db;
  const today = istDay(now);
  // 18:30 IST on the day (utcHour 13) unless told otherwise, never in the future.
  const at = (daysAgo, utcHour = 13) =>
    new Date(Math.min(new Date(`${addDays(today, -daysAgo)}T${String(utcHour).padStart(2, "0")}:00:00Z`).getTime(), now.getTime() - 60_000));
  const base = { is_active: 1, is_archived: 0, is_phone_verified: 1, country_code: "+91", created_at: now, updated_at: now };
  const { parent, children } = PARENT_DEMO;
  const hidden = { is_active: false, is_archived: true, created_at: now, updated_at: now };

  const { _id: parentId, ...parentFields } = parent;
  await upsert("users", parentId, { ...parentFields, ...base, name: "Meera K", dpdp_consent: { accepted_at: now, version: "dev-seed" } });
  for (const { _id, ...child } of children) {
    await upsert("users", _id, { ...child, ...base, role: "student", name: `${child.first_name} ${child.last_name}`, is_sample: true });
    await db.collection("student_links").updateOne(
      { student_id: _id, linked_user_id: parentId, link_type: "parent" },
      { $set: { source: "admin", status: "active", created_at: now, updated_at: now } },
      { upsert: true },
    );
  }

  const subjects = { Physics: id("ca1301"), Mathematics: id("ca1302"), Chemistry: id("ca1303") };
  for (const [title, _id] of Object.entries(subjects)) await upsert("subjects", _id, { title, slug: `demo-parent-${title.toLowerCase()}`, ...hidden });
  const [aarav, diya] = children;
  for (const [i, [subject, title, percent, mastery]] of CHAPTERS.entries()) {
    const chapterId = id(`ca14${i + 10}`);
    await upsert("chapters", chapterId, { title, slug: `demo-parent-${i}`, subject_ids: [subjects[subject]], course_ids: [id("ca0101")], ...hidden });
    const owners = i < 3 || i === 5 ? [[aarav, percent], [diya, Math.round(percent / 2)]] : [[aarav, percent]];
    for (const [child, value] of owners) {
      await db.collection("chapter_progress").updateOne(
        { user_id: child._id, chapter_id: chapterId, profile_id: null },
        { $set: { content_type: "episode", percent_complete: value, last_watched_at: at(i), created_at: now, updated_at: now } },
        { upsert: true },
      );
    }
    if (mastery !== null) {
      const topic = { "Friction": "Friction", "Fractions and Decimals": "Unit conversion", "Matter and Its States": "Derived quantities" }[title] ?? title;
      await db.collection("topic_mastery").updateOne(
        { user_id: aarav._id, topic, profile_id: null },
        { $set: { chapter_id: chapterId, subject, attempts: 8, correct: Math.round(mastery * 8), mastery, created_at: now, updated_at: now } },
        { upsert: true },
      );
    }
  }

  const exam = (userId, studentName, daysAgo, subject, chapter, correct, key) =>
    upsert("examresults", id(key), {
      userId, studentName, examClass: "7", subject, chapter, totalQuestions: 10, attempted: 10, unattempted: 0,
      correct, wrong: 10 - correct, percentage: correct * 10, score: correct, submittedAt: at(daysAgo), createdAt: at(daysAgo), updatedAt: at(daysAgo),
    });
  for (const [i, [daysAgo, subject, chapter, correct]] of EXAMS.entries()) await exam(aarav._id, "Aarav K", daysAgo, subject, chapter, correct, `e1a0${i}`);
  await exam(diya._id, "Diya K", 4, "Mathematics", "Sets and Numbers", 7, "e1b00");
  await exam(diya._id, "Diya K", 11, "Physics", "Mathematical Tools", 8, "e1b01");
  // Classmates: enough for a class average. Names never reach the parent.
  for (let i = 0; i < 6; i += 1) {
    const peer = id(`de11${i}`);
    await upsert("users", peer, { ...base, role: "student", first_name: `Classmate${i}`, class: "7", school_code: "EKL-DEMO" });
    await exam(peer, `Classmate${i}`, 6 + i, "Physics", "Friction", 5 + (i % 3), `e1c0${i}`);
  }

  const watch = async (child, daysAgo, minutes, n) =>
    upsert("watchdurationhistorystudios", id(`${child === aarav ? "da" : "db"}${n}`), {
      user_id: child._id, media_id: id(`${child === aarav ? "aa" : "ab"}${n}`), watched_duration: String(minutes * 60),
      video_duration: "00:45:00", updated_at: at(daysAgo, daysAgo % 5 === 0 ? 3 : 13), created_at: at(daysAgo),
    });
  const { default: Watch } = await import("../models/WatchDurationHistoryStudio.js");
  if (Watch.collection.name !== "watchdurationhistorystudios") throw new Error("watch collection name changed");
  for (let day = 0; day < 30; day += 1) {
    if (!REST_DAYS.has(day)) await watch(aarav, day, MINUTES[day % MINUTES.length], 100 + day);
    if (day % 3 === 1) await watch(diya, day, 20 + (day % 4) * 5, 200 + day);
  }

  for (const [child, streak] of [[aarav, 5], [diya, 1]]) {
    await db.collection("learner_stats").updateOne(
      { user_id: child._id, profile_id: null },
      { $set: { current_streak: streak, longest_streak: streak + 4, last_active_day: today, daily_goal_minutes: 30, created_at: now, updated_at: now } },
      { upsert: true },
    );
  }
}
