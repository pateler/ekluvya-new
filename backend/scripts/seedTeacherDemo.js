// Sample classes for reviewing the teacher dashboard, LOCAL throwaway database only.
// Teacher 9000000013 with Class 8 section A (12 students) and section B (5 students), all marked
// is_sample (the dashboard shows a "Demo data" badge). Catalogue rows are inactive so they never
// appear on the course screens.
import mongoose from "mongoose";
import { addDays, istDay } from "../lib/istDay.js";
import { assertLocalMongo } from "../lib/localDb.js";

const id = (hex) => new mongoose.Types.ObjectId(hex.padStart(24, "0"));
const pad = (n) => String(n).padStart(2, "0");

export const TEACHER_DEMO = {
  teacher: { _id: id("7e0001"), phone: "9000000013", role: "teacher", first_name: "Anita", last_name: "R" },
  school: "EKL-SAMPLE",
};

const SUBJECTS = ["Maths", "Physics", "Chemistry"];
const TITLES = {
  Maths: ["Linear Equations", "Comparing Quantities", "Rational Numbers", "Squares and Square Roots", "Cubes and Cube Roots", "Mensuration", "Exponents", "Factorisation", "Graphs", "Quadrilaterals", "Data Handling", "Algebraic Expressions", "Direct and Inverse Proportions", "Visualising Solids"],
  Physics: ["Force and Pressure", "Friction", "Sound", "Light", "Chemical Effects of Current", "Stars and the Solar System", "Some Natural Phenomena", "Motion", "Heat", "Magnetism", "Work and Energy", "Reflection", "Measurement"],
  Chemistry: ["Combustion and Flame", "Materials: Metals and Non-Metals", "Coal and Petroleum", "Synthetic Fibres and Plastics", "Air and Water Pollution", "Atoms and Molecules", "Acids and Bases", "Separation of Substances", "Chemical Changes", "Elements and Compounds", "Solutions", "Corrosion", "Fuels"],
};

// name, [maths, physics, chemistry] scores, syllabus %, streak, days since active, minutes this week, focus subject
const CLASS_A = [
  ["Meera P", [94, 89, 90], 88, 20, 0, 480, 2],
  ["Diya R", [86, 92, 86], 81, 12, 0, 410, 1],
  ["Arjun D", [85, 80, 84], 72, 9, 0, 350, 2],
  ["Ananya S", [86, 75, 72], 66, 8, 0, 300, 0],
  ["Vihaan B", [72, 78, 78], 61, 6, 0, 260, 1],
  ["Aarav K", [76, 72, 68], 58, 5, 0, 225, 0],
  ["Tanvi L", [66, 72, 72], 54, 3, 1, 190, 0],
  ["Sneha N", [70, 68, 66], 55, 4, 1, 205, 1],
  ["Karthik V", [70, 48, 71], 49, 2, 1, 150, 0],
  ["Pooja G", [55, 57, 62], 42, 1, 3, 95, 2],
  ["Rohan M", [40, 63, 59], 36, 0, 6, 60, 1],
  ["Ishaan T", [52, 45, 44], 28, 0, 9, 35, 0],
];
const CLASS_B = [
  ["Nisha A", [82, 78, 80], 64, 4, 0, 240, 0],
  ["Dev M", [64, 70, 66], 50, 2, 1, 160, 1],
  ["Sara K", [58, 52, 61], 38, 0, 5, 40, 2],
  ["Kabir J", [90, 88, 86], 79, 11, 0, 390, 0],
  ["Isha V", [74, 69, 72], 57, 3, 0, 210, 2],
];

async function upsert(collection, _id, fields) {
  await mongoose.connection.collection(collection).updateOne({ _id }, { $set: fields }, { upsert: true });
}

export async function seedTeacherDemo(now = new Date()) {
  assertLocalMongo(process.env.MONGO_URI, { label: "seed:teacher-demo" });
  const db = mongoose.connection.db;
  const today = istDay(now);
  const at = (daysAgo) => new Date(Math.min(new Date(`${addDays(today, -daysAgo)}T11:00:00Z`).getTime(), now.getTime() - 60_000));
  const stamp = { created_at: now, updated_at: now };
  const base = { is_active: 1, is_archived: 0, is_phone_verified: 1, country_code: "+91", ...stamp };
  const hidden = { is_active: false, is_archived: false, ...stamp };
  const { teacher, school } = TEACHER_DEMO;
  const { _id: teacherId, ...teacherFields } = teacher;
  await upsert("users", teacherId, { ...teacherFields, ...base, name: "Anita R", dpdp_consent: { accepted_at: now, version: "dev-seed" } });

  const classId = id("7e0100");
  await upsert("classes", classId, { title: "Class 8", slug: "demo-teacher-class-8", ...hidden });
  const subjectIds = SUBJECTS.map((_, i) => id(`7e020${i}`));
  for (const [i, title] of SUBJECTS.entries()) await upsert("subjects", subjectIds[i], { title, slug: `demo-teacher-${title.toLowerCase()}`, ...hidden });

  // 39 chapters (plus the dev catalogue class 8 chapter: 40), taken subject by subject so progress spreads over all three.
  const chapters = [];
  for (let i = 0; chapters.length < 39; i += 1) {
    for (const [s, subject] of SUBJECTS.entries()) {
      const title = TITLES[subject][i];
      if (!title || chapters.length >= 39) continue;
      const _id = id(`7e03${pad(chapters.length)}`);
      await upsert("chapters", _id, { title, slug: `demo-teacher-${chapters.length}`, class_ids: [classId], subject_ids: [subjectIds[s]], ...hidden });
      chapters.push({ _id, title, subject: s });
    }
  }
  // One video per subject and day, so each watched day is its own row.
  const videoId = (subject, day) => id(`7e1${subject}${pad(day)}`);
  for (let s = 0; s < 3; s += 1) {
    const own = chapters.filter((c) => c.subject === s);
    for (let day = 0; day < 30; day += 1) {
      const chapter = own[Math.floor(day / 3) % own.length];
      await upsert("masterdetails", videoId(s, day), {
        title: `${chapter.title}: lesson ${(day % 3) + 1}`, slug: `demo-teacher-video-${s}-${day}`, chapter: chapter._id,
        sho_type: 1, video_duration: "00:45:00", status: 0, is_active: 0, is_archived: 0, is_published: 0, ...stamp,
      });
    }
  }

  const people = [...CLASS_A.map((p) => ["A", p]), ...CLASS_B.map((p) => ["B", p])];
  const students = [];
  for (const [n, [section, [name, scores, syllabus, streak, ago, minutes, focus]]] of people.entries()) {
    const _id = id(`7e20${pad(n)}`);
    const [first_name, last_name] = name.split(" ");
    students.push({ _id, name, section });
    await upsert("users", _id, { first_name, last_name, name, role: "student", class: "8", section, school_code: school, is_sample: true, ...base });
    await db.collection("student_links").updateOne(
      { student_id: _id, linked_user_id: teacherId, link_type: "teacher" },
      { $set: { school_code: school, class: "8", section, source: "admin", status: "active", ...stamp } },
      { upsert: true },
    );

    // Exams: Physics 18 days ago, Chemistry 11, Maths 4; Ananya also has an earlier, higher Maths test.
    const exams = [[1, 18], [2, 11], [0, 4]].map(([s, days]) => [s, days, scores[s]]);
    if (name === "Ananya S") exams.push([0, 25, 93]);
    for (const exam of exams) exam[1] += ago; // no test after the last active day
    for (const [k, [s, days, percentage]] of exams.entries()) {
      const chapter = chapters.filter((c) => c.subject === s)[name === "Ananya S" ? (s === 1 ? 1 : 0) : 0];
      await upsert("examresults", id(`7e3${pad(n)}${k}`), {
        userId: _id, studentName: name, examClass: "8", subject: SUBJECTS[s], chapter: chapter.title, totalQuestions: 100, attempted: 100,
        unattempted: 0, correct: percentage, wrong: 100 - percentage, percentage, score: percentage, submittedAt: at(days), createdAt: at(days), updatedAt: at(days),
      });
    }

    // Chapter progress: whole chapters first, the remainder on one more.
    let points = Math.round(syllabus * 40);
    for (let c = 0; c < chapters.length && points > 0; c += 1) {
      const percent = Math.min(100, points);
      points -= percent;
      await db.collection("chapter_progress").updateOne(
        { user_id: _id, chapter_id: chapters[c]._id, profile_id: null },
        { $set: { content_type: "episode", percent_complete: percent, last_watched_at: at(ago), ...stamp } },
        { upsert: true },
      );
    }

    const watch = (day, subject, mins) =>
      upsert("watchdurationhistorystudios", id(`7e4${pad(n)}${subject}${pad(day)}`), {
        user_id: _id, media_id: videoId(subject, day), watched_duration: String(mins * 60), video_duration: "00:45:00", updated_at: at(day), created_at: at(day),
      });
    const days = ago > 6 ? [ago] : Array.from({ length: 7 - ago }, (_, i) => ago + i);
    const each = Math.floor(minutes / days.length);
    for (const [i, day] of days.entries()) {
      const mins = i === 0 ? minutes - each * (days.length - 1) : each;
      const other = (focus + 1 + (i % 2)) % 3;
      await watch(day, focus, Math.max(1, Math.round(mins * 0.7)));
      await watch(day, other, Math.max(0, mins - Math.max(1, Math.round(mins * 0.7))));
    }
    for (let day = Math.max(7, ago + 1); day < 30; day += 2) await watch(day, (focus + day) % 3, Math.max(5, Math.round(minutes / 4)));

    await db.collection("learner_stats").updateOne(
      { user_id: _id, profile_id: null },
      { $set: { current_streak: streak, longest_streak: streak + 3, last_active_day: addDays(today, -ago), daily_goal_minutes: 30, ...stamp } },
      { upsert: true },
    );

    const weakest = scores.indexOf(Math.min(...scores));
    const topics =
      name === "Ananya S"
        ? [["Linear Equations", 0, 0.9], ["Force and Pressure", 1, 0.5], ["Friction", 1, 0.55]]
        : [[chapters.find((c) => c.subject === weakest).title, weakest, scores[weakest] / 100]];
    for (const [topic, s, mastery] of topics) {
      await db.collection("topic_mastery").updateOne(
        { user_id: _id, topic, profile_id: null },
        { $set: { subject: SUBJECTS[s], chapter_id: chapters.find((c) => c.title === topic)?._id, attempts: 8, correct: Math.round(mastery * 8), mastery, last_attempt_at: at(ago + 2), ...stamp } },
        { upsert: true },
      );
    }
  }

  const { Doubt, LiveSession, QuickCheck, Attempt } = await import("../models/Learning.js");
  const chapterNamed = (title) => chapters.find((c) => c.title === title)._id;
  const who = (name) => students.find((s) => s.name === name)._id;
  const doubts = [
    [1, "Ananya S", "Linear Equations", "Why does the sign change?", "When I move a number to the other side its sign changes. Why does that happen?", [["Arjun D", "student", "You are subtracting the same number from both sides.", false]]],
    [2, "Rohan M", "Force and Pressure", "Pressure and area", "Why does a sharp knife cut better than a blunt one?", []],
    [3, "Pooja G", "Combustion and Flame", "Blue and yellow flames", "What makes one flame blue and another yellow?", []],
    [4, "Karthik V", "Friction", "Is friction always bad?", "Our book says friction is a necessary evil. What does that mean?", [["teacher", "teacher", "It wastes energy and wears parts, but without it we could not walk or write.", true]]],
  ];
  for (const [n, author, chapter, title, body, answers] of doubts) {
    await Doubt.updateOne(
      { _id: id(`7e500${n}`) },
      {
        $set: {
          chapterId: chapterNamed(chapter), authorId: who(author), title, body, moderationStatus: "approved", contentType: "episode",
          upvotes: students.slice(0, n).map((s) => s._id), upvoteCount: n,
          answers: answers.map(([by, role, text, verified]) => ({ authorId: by === "teacher" ? teacherId : who(by), role, body: text, isTeacherVerified: verified, createdAt: at(1) })),
        },
      },
      { upsert: true },
    );
  }

  const checks = [
    [1, 60, "Solve: 2x + 4 = 10. What is x?", ["2", "3", "4"], "3", "Take 4 from both sides, then divide by 2."],
    [2, 0, "Which side of an equation can you add to?", ["Left only", "Both sides together", "Right only"], "Both sides together", "An equation stays balanced when both sides change alike."],
  ];
  for (const [n, sec, prompt, options, correctAnswer, explanation] of checks) {
    const checkId = id(`7e600${n}`);
    await QuickCheck.updateOne(
      { _id: checkId },
      { $set: { lessonId: videoId(0, 0), contentType: "episode", triggerType: sec ? "timestamp" : "end_of_video", triggerSec: sec, prompt, options, correctAnswer, explanation, topicTags: ["Linear Equations"], createdBy: teacherId } },
      { upsert: true },
    );
    for (const [i, student] of students.slice(0, 8).entries()) {
      await Attempt.updateOne(
        { userId: student._id, quickCheckId: checkId },
        { $set: { mode: "quick_check", lessonId: videoId(0, 0), contentType: "episode", score: i < 8 - n * 2 ? 100 : 0, answers: [] } },
        { upsert: true },
      );
    }
  }

  await LiveSession.updateOne(
    { _id: id("7e7001") },
    {
      $set: {
        title: "Linear Equations doubt hour", description: "Bring one question from the chapter.", facultyName: "Anita R", createdBy: teacherId,
        scheduledAt: new Date(now.getTime() + 2 * 24 * 3600_000), durationMin: 45, joinUrl: "https://meet.example.com/sample-class", schoolCode: school, className: "8", section: "A", subject: "Maths",
      },
    },
    { upsert: true },
  );

  const { default: Rating } = await import("../models/Rating.js");
  const reviews = [[5, "The worked examples made it clear."], [4, "Good pace, I could follow."], [5, "I liked the last summary."], [3, "A little fast in the middle."], [4, "Helpful before the test."], [5, ""], [2, "Needs more practice questions."], [4, "Clear voice and board work."]];
  for (const [i, [points, text]] of reviews.entries()) {
    await Rating.updateOne(
      { _id: id(`7e800${i}`) },
      { $set: { user_id: students[i]._id, master_details_id: videoId(i % 2, i % 3), rating_points: points, feed_back: text, is_archived: false, created_at: at(i * 9), updated_at: at(i * 9) } },
      { upsert: true, timestamps: false },
    );
  }
}
