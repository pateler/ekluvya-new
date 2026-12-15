// Which classes a teacher may see. TEACHER_ASSIGNMENT_MODE:
//   membership: the old rule only (active student_links rows with link_type "teacher", services/teacherScope.js)
//   assignment: only the new teacher_assignments rows (active, inside validFrom/validTo)
//   both (default): the union; a class assigned both ways keeps the broader subject scope
import mongoose from "mongoose";
import TeacherAssignment from "../models/TeacherAssignment.js";
import User from "../models/User.js";
import { ROLE, roleFilter } from "../lib/roles.js";
import { classKey, membershipClasses, setClassResolver } from "./teacherScope.js";

export const assignmentMode = () => {
  const mode = String(process.env.TEACHER_ASSIGNMENT_MODE || "both").trim().toLowerCase();
  return ["assignment", "membership", "both"].includes(mode) ? mode : "both";
};

async function fromAssignments(teacherId, now) {
  const rows = await TeacherAssignment.find({
    teacherId,
    active: true,
    $and: [{ $or: [{ validFrom: null }, { validFrom: { $lte: now } }] }, { $or: [{ validTo: null }, { validTo: { $gte: now } }] }],
  }).lean();
  const classes = new Map();
  for (const row of rows) {
    const filter = { school_code: row.schoolId, class: row.classLevel, is_archived: { $nin: [1, true] } };
    if (row.section) filter.section = row.section;
    const students = await User.find({ $and: [filter, roleFilter(ROLE.STUDENT)] }).select("_id").lean();
    const base = { school_code: row.schoolId, class: row.classLevel, section: row.section || "" };
    const key = classKey(base);
    const entry = classes.get(key) ?? { key, ...base, subjects: [], open: false, ids: new Map() };
    for (const s of students) entry.ids.set(String(s._id), s._id);
    if (row.subjectName) entry.subjects.push(row.subjectName);
    else entry.open = true;
    classes.set(key, entry);
  }
  return [...classes.values()].map(({ ids, open, subjects, ...c }) => ({ ...c, subjects: open || !subjects.length ? null : [...new Set(subjects)], studentIds: [...ids.values()] }));
}

/** Same shape as teacherScope.teacherClasses: [{ key, school_code, class, section, subjects|null, studentIds }]. */
export async function resolveTeacherClasses(teacherId, now = new Date()) {
  const mode = assignmentMode();
  const tid = new mongoose.Types.ObjectId(String(teacherId));
  const [old, fresh] = await Promise.all([mode === "assignment" ? [] : membershipClasses(tid), mode === "membership" ? [] : fromAssignments(tid, now)]);
  const merged = new Map();
  for (const c of [...old, ...fresh]) {
    const prev = merged.get(c.key);
    if (!prev) { merged.set(c.key, { ...c, studentIds: [...c.studentIds] }); continue; }
    const seen = new Set(prev.studentIds.map(String));
    for (const id of c.studentIds) if (!seen.has(String(id))) prev.studentIds.push(id);
    prev.subjects = prev.subjects === null || c.subjects === null ? null : [...new Set([...prev.subjects, ...c.subjects])];
  }
  return [...merged.values()].sort((a, b) => a.school_code.localeCompare(b.school_code) || a.class.localeCompare(b.class, "en", { numeric: true }) || a.section.localeCompare(b.section));
}

setClassResolver((teacherId) => resolveTeacherClasses(teacherId));
