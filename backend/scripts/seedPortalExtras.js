// Extras for the parent/teacher API on the LOCAL throwaway database only (dev:local), after seedParentDemo and
// seedTeacherDemo: TeacherAssignment rows (the new assignment model, both sample classes), StudyDay rollups for every
// sample student, and cached weekly digests / AI summaries (mock provider = deterministic template) so the digest and
// summary screens have content on first load. Every row it writes is marked isSample (new collections) and refers
// only to is_sample users. Refuses non-local databases.
import { addDays, istDay } from "../lib/istDay.js";
import { assertLocalMongo } from "../lib/localDb.js";
import TeacherAssignment from "../models/TeacherAssignment.js";
import WeeklyDigest from "../models/WeeklyDigest.js";
import User from "../models/User.js";
import { rebuildStudyDays } from "../services/analytics/studyDayRollup.js";
import { ensureDigest, mockProvider } from "../services/ai/digestService.js";
import { buildParentDashboard } from "../services/parentDashboardService.js";
import { buildClassOverview, buildStudentOverview } from "../services/teacherDashboardService.js";
import { resolveTeacherClasses } from "../services/teacherAssignmentService.js";
import { classFacts, currentWeek, parentFacts, studentFacts } from "../services/portalFacts.js";
import { PARENT_DEMO } from "./seedParentDemo.js";
import { TEACHER_DEMO } from "./seedTeacherDemo.js";

export async function seedPortalExtras(now = new Date()) {
  assertLocalMongo(process.env.MONGO_URI, { label: "seed:portal-extras" });
  const teacherId = TEACHER_DEMO.teacher._id;
  const today = istDay(now);
  const week = currentWeek(now);

  // 1. New-model assignment for both sample sections (TEACHER_ASSIGNMENT_MODE=both merges it with the old links).
  for (const section of ["A", "B"]) {
    await TeacherAssignment.updateOne(
      { teacherId, schoolId: TEACHER_DEMO.school, classLevel: "8", section },
      { $set: { active: true, validFrom: null, validTo: null, isSample: true } },
      { upsert: true },
    );
  }

  // 2. StudyDay rollups (30 days) for every sample student.
  const students = await User.find({ is_sample: true, role: "student" }).select("_id").lean();
  for (const s of students) await rebuildStudyDays(s._id, addDays(today, -30), today);

  // 3. Cached digests and summaries for the current week (en + hi), template text from the mock provider.
  const digests = [];
  for (const child of PARENT_DEMO.children) {
    const student = await User.findById(child._id).lean();
    for (const language of ["en", "hi"]) {
      digests.push(await ensureDigest({ kind: "parent_child", subjectId: student._id, week, language, provider: mockProvider, now,
        loadFacts: async () => parentFacts(await buildParentDashboard(student, now)), basedOn: ["activity_7_days", "exam_results", "chapter_progress"] }));
    }
  }
  for (const c of await resolveTeacherClasses(teacherId, now)) {
    const overview = await buildClassOverview(c, now);
    const label = `Class ${c.class}${c.section ? ` ${c.section}` : ""}`;
    digests.push(await ensureDigest({ kind: "teacher_class", subjectId: c.key, week, language: "en", provider: mockProvider, now,
      loadFacts: async () => classFacts(overview, label), basedOn: ["activity_7_days", "exam_results", "class_roster"] }));
    for (const id of c.studentIds.slice(0, 3)) {
      const detail = await buildStudentOverview(await User.findById(id).lean(), c, now);
      if (detail) digests.push(await ensureDigest({ kind: "teacher_student", subjectId: id, week, language: "en", provider: mockProvider, now,
        loadFacts: async () => studentFacts(detail), basedOn: ["activity_7_days", "exam_results", "topic_mastery"] }));
    }
  }
  const ids = digests.map((d) => d.digest?._id).filter(Boolean);
  await WeeklyDigest.updateMany({ _id: { $in: ids } }, { $set: { isSample: true } });
  return { assignments: 2, studyDayProfiles: students.length, digests: ids.length };
}

