// new file (audit phase 4). Demo username logins for the teacher and parent dashboards, LOCAL ONLY (dev:local).
//   demo.teacher / Teach@Demo#2026  -> Class 8 section A of the sample school (the 12 sample students)
//   demo.parent  / Parent@Demo#2026 -> the sample children Aarav K and Diya K
// Both accounts are isSample and exempt from the first-login password change. The seed refuses unless MONGO_URI
// is in-memory/loopback and DEPLOY_ENV is not production; a production server refuses to start while either
// username exists (lib/staffDemo.js). Never run this against staging or production.
// Run after seedTeacherDemo() and seedParentDemo() (it links to their sample students).
import crypto from "node:crypto";
import mongoose from "mongoose";
import { demoSeedAllowed } from "../lib/staffDemo.js";
import { hashPassword } from "../lib/staffPassword.js";
import { PARENT_DEMO } from "./seedParentDemo.js";
import { TEACHER_DEMO } from "./seedTeacherDemo.js";

const id = (hex) => new mongoose.Types.ObjectId(hex.padStart(24, "0"));

export const DEMO_LOGINS = {
  teacher: { _id: id("7e0d01"), username: "demo.teacher", password: "Teach@Demo#2026", role: "teacher", first_name: "Demo", last_name: "Teacher" },
  parent: { _id: id("de1d01"), username: "demo.parent", password: "Parent@Demo#2026", role: "parent", first_name: "Demo", last_name: "Parent" },
};

export async function seedStaffDemo(now = new Date()) {
  const allowed = demoSeedAllowed();
  if (!allowed.ok) throw new Error(`[seed:staff-demo] refusing to run: ${allowed.reason}`);
  const db = mongoose.connection.db;
  const users = db.collection("users");
  const school = TEACHER_DEMO.school;
  const stamp = { created_at: now, updated_at: now };

  for (const { _id, password, ...fields } of Object.values(DEMO_LOGINS)) {
    await users.updateOne(
      { _id },
      {
        $set: {
          ...fields,
          name: `${fields.first_name} ${fields.last_name}`,
          user_type: "b2b",
          passwordHash: await hashPassword(password),
          // The old admission login answers "Invalid username or password" for these usernames.
          password: await hashPassword(crypto.randomBytes(32).toString("hex")),
          mustChangePassword: false,
          passwordChangedAt: now,
          failedLoginCount: 0,
          isSample: true,
          is_sample: true,
          is_active: 1,
          is_archived: 0,
          dpdp_consent: { accepted_at: now, version: "dev-seed" },
          ...(fields.role === "teacher" ? { school_code: school } : {}),
          ...stamp,
        },
        $unset: { lockedUntil: 1 },
      },
      { upsert: true },
    );
  }

  // Teacher: Class 8 section A of the sample school, and a teacher link to each of its 12 sample students.
  const teacherId = DEMO_LOGINS.teacher._id;
  await db.collection("teacher_assignments").updateOne(
    { teacherId, schoolId: school, classLevel: "8", section: "A" },
    { $set: { subjectId: null, subjectName: null, active: true, validFrom: null, validTo: null, isSample: true, createdAt: now, updatedAt: now } },
    { upsert: true },
  );
  const classA = await users
    .find({ role: "student", school_code: school, class: "8", section: "A", is_sample: true }, { projection: { _id: 1 } })
    .toArray();
  for (const s of classA) {
    await db.collection("student_links").updateOne(
      { student_id: s._id, linked_user_id: teacherId, link_type: "teacher" },
      { $set: { school_code: school, class: "8", section: "A", source: "admin", status: "active", ...stamp } },
      { upsert: true },
    );
  }

  // Parent: the two sample children (Aarav K and Diya K).
  const parentId = DEMO_LOGINS.parent._id;
  for (const child of PARENT_DEMO.children) {
    await db.collection("student_links").updateOne(
      { student_id: child._id, linked_user_id: parentId, link_type: "parent" },
      { $set: { source: "admin", status: "active", ...stamp } },
      { upsert: true },
    );
  }
  return { teacherStudents: classA.length, parentChildren: PARENT_DEMO.children.length };
}
