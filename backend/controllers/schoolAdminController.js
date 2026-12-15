// School admin area: teachers, the school's students, and teacher assignments
// (docs/role-based-access-plan.md §2.7 / §2.9). Routes must run sign-in and
// requireRole("school_admin", "admin") first.
//
// Scope: a school_admin only ever works inside their own school_code. An admin may
// pass ?school_code= (or body.school_code) to pick a school; without it, lists cover
// every school and creating a teacher is refused.
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import StudentLink from "../models/StudentLink.js";
import User from "../models/User.js";
import UserV1 from "../models/User1.js";
import UserDevice from "../models/UserDevice.js";
import { ROLE, getUserRole, roleFilter, withRole } from "../lib/roles.js";
import {
  MAX_STUDENTS_PER_REQUEST,
  createLinks,
  revokeLink,
  serializeLink,
} from "../services/studentLink.service.js";
import { getStudentDetail, getStudentsSummary } from "../services/studentProgress.service.js";
import { analyticsCsv, buildSchoolAnalytics } from "../services/weeklyDigestService.js";

const fail = (message, statusCode = 422) => {
  throw Object.assign(new Error(message), { statusCode });
};

// Expected errors carry statusCode and a message safe to show; anything else is logged.
const sendError = (res, error, fallback) => {
  if (error?.code === 11000) {
    return res.status(409).json({
      success: false,
      message: "A teacher with this username, email or mobile number already exists",
    });
  }
  if (!error?.statusCode) console.error(`${fallback}:`, error);
  return res.status(error?.statusCode || 500).json({
    success: false,
    message: error?.statusCode ? error.message : fallback,
    ...(error?.details ? { details: error.details } : {}),
  });
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const cleanText = (value, maxLength = 100) => {
  if (value === undefined || value === null) return null;
  const text = String(value).trim();
  return text === "" ? null : text.slice(0, maxLength);
};

// Case-insensitive, whitespace-tolerant match (class / school values are typed by hand).
const looseMatch = (value) => new RegExp(`^\\s*${escapeRegex(value)}\\s*$`, "i");

const toObjectId = (value, name) => {
  if (typeof value !== "string" || !/^[a-f\d]{24}$/i.test(value)) fail(`${name} is not a valid id`);
  return new mongoose.Types.ObjectId(value);
};

const isAdmin = (req) => getUserRole(req.user) === ROLE.ADMIN;

// The school this request works in: the school admin's own, or the one an admin picked.
// Returns null only for an admin who picked none ("all schools").
const schoolOf = (req) => {
  if (isAdmin(req)) return cleanText(req.query?.school_code ?? req.body?.school_code);
  const own = cleanText(req.user.school_code);
  if (!own) fail("Your account is not assigned to a school", 403);
  return own;
};

const schoolFilter = (school) => (school ? { school_code: looseMatch(school) } : {});

// Same normalisation as createSchoolAdmin: digits only, Indian 91 prefix dropped.
const normalizePhone = (value) => {
  if (value === undefined || value === null || String(value).trim() === "") return null;
  let phone = String(value).replace(/[^0-9]/g, "");
  if (phone.startsWith("91") && phone.length === 12) phone = phone.slice(2);
  if (!/^\d{10}$/.test(phone)) fail("Mobile number must have 10 digits");
  return phone;
};

const normalizeEmail = (value) => {
  if (value === undefined || value === null || String(value).trim() === "") return null;
  const email = String(value).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail("Email address is not valid");
  return email;
};

const tempPassword = () => crypto.randomBytes(6).toString("hex");
const hashPassword = async (password) => bcrypt.hash(password, await bcrypt.genSalt(10));

// Signs the user out everywhere (as logoutAllDevices does); protect then rejects
// their tokens because no active device row is left.
const endSessions = (userId) => UserDevice.deleteMany({ user_id: userId });

const TEACHER_FIELDS =
  "username first_name last_name email phone school_code school_name is_active must_change_password created_at last_login lastLogin";

const serializeTeacher = (teacher, linkedStudents = 0) => ({
  id: String(teacher._id),
  username: teacher.username ?? null,
  first_name: teacher.first_name ?? null,
  last_name: teacher.last_name ?? null,
  email: teacher.email ?? null,
  phone: teacher.phone ?? null,
  school_code: teacher.school_code ?? null,
  school_name: teacher.school_name ?? null,
  is_active: teacher.is_active !== 0 && teacher.is_active !== false,
  must_change_password: teacher.must_change_password === 1 || teacher.must_change_password === "1",
  last_login: teacher.last_login ?? teacher.lastLogin ?? null,
  created_at: teacher.created_at ?? null,
  linked_students: linkedStudents,
});

// A teacher of the request's school, or 404.
const findTeacher = async (req, id) => {
  const teacher = await User.findOne({
    _id: toObjectId(String(id ?? ""), "teacher id"),
    role: ROLE.TEACHER,
    is_archived: { $nin: [1, true] },
    ...schoolFilter(schoolOf(req)),
  })
    .select(TEACHER_FIELDS)
    .lean();
  if (!teacher) fail("Teacher not found", 404);
  return teacher;
};

// Phone / email must be unused among teachers; username unused by anyone.
const assertTeacherIdentityFree = async ({ username, phone, email, exceptId }) => {
  const not = exceptId ? { _id: { $ne: exceptId } } : {};
  if (username && (await User.exists({ username: new RegExp(`^${escapeRegex(username)}$`, "i"), ...not }))) {
    fail("This username is already taken", 409);
  }
  const or = [];
  if (phone) or.push({ phone });
  if (email) or.push({ email });
  if (or.length && (await User.exists(withRole({ $or: or, ...not }, ROLE.TEACHER)))) {
    fail("A teacher with this email or mobile number already exists", 409);
  }
};

const noStore = (res) => res.set("Cache-Control", "no-store");

// ---------------------------------------------------------------------------
// Teachers
// ---------------------------------------------------------------------------

// GET /api/school-admin/teachers?search=&school_code= (admin only)
export const listTeachers = async (req, res) => {
  try {
    const query = { role: ROLE.TEACHER, is_archived: { $nin: [1, true] }, ...schoolFilter(schoolOf(req)) };
    const term = cleanText(req.query.search);
    if (term) {
      const pattern = new RegExp(escapeRegex(term), "i");
      query.$or = [{ first_name: pattern }, { last_name: pattern }, { username: pattern }];
    }
    const teachers = await User.find(query)
      .select(TEACHER_FIELDS)
      .sort({ first_name: 1, last_name: 1, _id: 1 })
      .limit(1000)
      .lean();
    const counts = await StudentLink.aggregate([
      {
        $match: {
          linked_user_id: { $in: teachers.map((t) => t._id) },
          link_type: ROLE.TEACHER,
          status: "active",
        },
      },
      { $group: { _id: "$linked_user_id", count: { $sum: 1 } } },
    ]);
    const countById = new Map(counts.map((c) => [String(c._id), c.count]));
    return res.json({
      success: true,
      data: teachers.map((t) => serializeTeacher(t, countById.get(String(t._id)) || 0)),
    });
  } catch (error) {
    return sendError(res, error, "Unable to load teachers");
  }
};

// POST /api/school-admin/teachers
// body: { username, first_name, last_name?, phone?, email?, school_code? (admin only) }
// The temporary password is in the response once; the teacher must change it at
// first sign-in (username + password, the existing admission login).
export const createTeacher = async (req, res) => {
  try {
    const school = schoolOf(req);
    if (!school) fail("school_code is required");

    const username = cleanText(req.body?.username, 50);
    if (!username || !/^[A-Za-z0-9._-]{3,50}$/.test(username)) {
      fail("Username must be 3-50 letters, digits, dots, dashes or underscores");
    }
    const firstName = cleanText(req.body?.first_name, 60);
    if (!firstName) fail("First name is required");
    const lastName = cleanText(req.body?.last_name, 60);
    const phone = normalizePhone(req.body?.phone);
    const email = normalizeEmail(req.body?.email);
    if (!phone && !email) fail("Email or mobile number is required");

    await assertTeacherIdentityFree({ username, phone, email });

    // School name copied from the creating school admin, when they have one.
    const schoolName = isAdmin(req)
      ? cleanText(req.body?.school_name)
      : cleanText((await UserV1.findById(req.user._id).select("school_name").lean())?.school_name);

    const password = tempPassword();
    const now = new Date();
    const teacher = await UserV1.create({
      username,
      user_type: "b2b",
      role: ROLE.TEACHER,
      first_name: firstName,
      last_name: lastName,
      email,
      phone,
      school_code: school,
      school_name: schoolName,
      password: await hashPassword(password),
      must_change_password: 1,
      is_email_verified: email ? 1 : 0,
      is_phone_verified: phone ? 1 : 0,
      is_active: 1,
      is_archived: 0,
      auth_methods: ["password"],
      created_at: now,
      updated_at: now,
    });

    noStore(res);
    return res.status(201).json({
      success: true,
      message: "Teacher created. Share the temporary password; it is shown only once.",
      data: { teacher: serializeTeacher(teacher.toObject()), temporary_password: password },
    });
  } catch (error) {
    return sendError(res, error, "Unable to create the teacher");
  }
};

// PATCH /api/school-admin/teachers/:id
// body: any of { first_name, last_name, phone, email, is_active }
// Deactivating signs the teacher out everywhere.
export const updateTeacher = async (req, res) => {
  try {
    const teacher = await findTeacher(req, req.params.id);
    const body = req.body || {};
    const set = {};

    if (body.first_name !== undefined) {
      const firstName = cleanText(body.first_name, 60);
      if (!firstName) fail("First name is required");
      set.first_name = firstName;
    }
    if (body.last_name !== undefined) set.last_name = cleanText(body.last_name, 60);
    if (body.phone !== undefined) set.phone = normalizePhone(body.phone);
    if (body.email !== undefined) set.email = normalizeEmail(body.email);
    if (body.is_active !== undefined) {
      if (![true, false, 1, 0, "1", "0"].includes(body.is_active)) fail("is_active must be true or false");
      set.is_active = [true, 1, "1"].includes(body.is_active) ? 1 : 0;
    }
    if (!Object.keys(set).length) fail("Nothing to update");

    const phone = "phone" in set ? set.phone : teacher.phone;
    const email = "email" in set ? set.email : teacher.email;
    if (!phone && !email) fail("Email or mobile number is required");
    if ("phone" in set || "email" in set) {
      await assertTeacherIdentityFree({
        phone: "phone" in set ? set.phone : null,
        email: "email" in set ? set.email : null,
        exceptId: teacher._id,
      });
    }

    set.updated_at = new Date();
    const updated = await User.findOneAndUpdate(
      { _id: teacher._id, role: ROLE.TEACHER },
      { $set: set },
      { returnDocument: "after", lean: true },
    ).select(TEACHER_FIELDS);
    if (set.is_active === 0) await endSessions(teacher._id);

    return res.json({ success: true, message: "Teacher updated", data: serializeTeacher(updated) });
  } catch (error) {
    return sendError(res, error, "Unable to update the teacher");
  }
};

// POST /api/school-admin/teachers/:id/reset-password
// New temporary password (shown once); the teacher is signed out everywhere and
// must change it at next sign-in.
export const resetTeacherPassword = async (req, res) => {
  try {
    const teacher = await findTeacher(req, req.params.id);
    const password = tempPassword();
    await User.updateOne(
      { _id: teacher._id, role: ROLE.TEACHER },
      { $set: { password: await hashPassword(password), must_change_password: 1, updated_at: new Date() } },
    );
    await endSessions(teacher._id);

    noStore(res);
    return res.json({
      success: true,
      message: "Password reset. Share the temporary password; it is shown only once.",
      data: { teacher_id: String(teacher._id), temporary_password: password },
    });
  } catch (error) {
    return sendError(res, error, "Unable to reset the password");
  }
};

// ---------------------------------------------------------------------------
// Students
// ---------------------------------------------------------------------------

// Active student accounts of the school, optionally one class / section.
const schoolStudentQuery = (school, className, section) => {
  const and = [roleFilter(ROLE.STUDENT), { is_archived: { $nin: [1, true] } }];
  if (school) and.push(schoolFilter(school));
  const cls = cleanText(className);
  const sec = cleanText(section);
  if (cls) and.push({ class: looseMatch(cls) });
  if (sec) and.push({ section: looseMatch(sec) });
  return { $and: and };
};

// GET /api/school-admin/students?class=&section=&search=&page=&limit=
// The school's students with summary numbers (also the assignment picker).
export const listStudents = async (req, res) => {
  try {
    const school = schoolOf(req);
    if (!school) fail("school_code is required");
    const studentIds = await User.distinct(
      "_id",
      schoolStudentQuery(school, req.query.class, req.query.section),
    );
    const data = await getStudentsSummary({
      studentIds,
      search: req.query.search,
      page: req.query.page,
      limit: req.query.limit,
    });
    return res.json({ success: true, data });
  } catch (error) {
    return sendError(res, error, "Unable to load students");
  }
};

// GET /api/school-admin/students/:studentId?recent=
// req.student is set by requireStudentAccess, which checks the school.
export const getStudentProgress = async (req, res) => {
  try {
    const data = await getStudentDetail({ student: req.student, recentLimit: req.query.recent });
    return res.json({ success: true, data });
  } catch (error) {
    return sendError(res, error, "Unable to load student progress");
  }
};

// ---------------------------------------------------------------------------
// Assignments (teacher <-> students)
// ---------------------------------------------------------------------------

// GET /api/school-admin/assignments?teacher_id=
export const listAssignments = async (req, res) => {
  try {
    const teacher = await findTeacher(req, req.query.teacher_id);
    const links = await StudentLink.find({
      linked_user_id: teacher._id,
      link_type: ROLE.TEACHER,
      status: "active",
    })
      .sort({ class: 1, section: 1, created_at: 1 })
      .lean();
    const students = await User.find({ _id: { $in: links.map((l) => l.student_id) } })
      .select("first_name last_name class section")
      .lean();
    const byId = new Map(students.map((s) => [String(s._id), s]));
    return res.json({
      success: true,
      data: {
        teacher: serializeTeacher(teacher, links.length),
        assignments: links.map((link) => {
          const student = byId.get(String(link.student_id));
          return {
            ...serializeLink(link),
            student_first_name: student?.first_name ?? null,
            student_last_name: student?.last_name ?? null,
            student_class: student?.class ?? null,
            student_section: student?.section ?? null,
          };
        }),
      },
    });
  } catch (error) {
    return sendError(res, error, "Unable to load assignments");
  }
};

// POST /api/school-admin/assignments
// body: { teacher_id, student_ids?: [], class?, section?, subject? }
//   student_ids  link exactly these students, or
//   class        link every current student of that class (and section, if given)
// Idempotent: existing links are re-activated, never duplicated.
export const createAssignments = async (req, res) => {
  try {
    const school = schoolOf(req);
    if (!school) fail("school_code is required");
    const teacher = await findTeacher(req, req.body?.teacher_id);
    const { student_ids: studentIdsInput, class: className, section, subject } = req.body || {};

    let studentIds;
    // Picked students: the body's class / section (if any) is the class taught.
    // Whole class: each link takes the student's own class / section.
    let linkClass = className;
    let linkSection = section;
    if (Array.isArray(studentIdsInput) && studentIdsInput.length) {
      studentIds = studentIdsInput.map(String);
    } else if (cleanText(className)) {
      linkClass = undefined;
      linkSection = undefined;
      studentIds = (
        await User.distinct("_id", schoolStudentQuery(school, className, section))
      ).map(String);
      if (!studentIds.length) fail("No students found in this class", 404);
      if (studentIds.length > MAX_STUDENTS_PER_REQUEST) {
        fail(`This class has more than ${MAX_STUDENTS_PER_REQUEST} students; assign by section`);
      }
    } else {
      fail("Select students or a class");
    }

    // A school admin's students are checked against their school inside createLinks;
    // an admin may link students of any school.
    const result = await createLinks({
      actor: req.user,
      linkType: ROLE.TEACHER,
      linkedUserId: String(teacher._id),
      studentIds,
      className: linkClass,
      section: linkSection,
      subject,
    });

    return res.status(result.created ? 201 : 200).json({
      success: true,
      message: "Students assigned",
      data: {
        requested: result.requested,
        created: result.created,
        reactivated: result.updated,
        skipped: result.unchanged,
      },
    });
  } catch (error) {
    return sendError(res, error, "Unable to assign students");
  }
};

// DELETE /api/school-admin/assignments/:linkId
// revokeLink allows a school admin only for students of their own school.
export const deleteAssignment = async (req, res) => {
  try {
    const link = await revokeLink({
      actor: req.user,
      linkId: req.params.linkId,
      reason: cleanText(req.body?.reason, 300) || "Removed by school admin",
    });
    return res.json({ success: true, message: "Assignment removed", data: link });
  } catch (error) {
    return sendError(res, error, "Unable to remove the assignment");
  }
};

// F14 addition (nothing above changed).
// GET /api/school-admin/analytics?class=&section=&days=7&format=json|csv
// Same school scoping as listStudents; at most MAX_ANALYTICS_STUDENTS students.
const MAX_ANALYTICS_STUDENTS = 5000;
export const getAnalytics = async (req, res) => {
  try {
    const school = schoolOf(req);
    if (!school) fail("school_code is required");
    const days = Math.min(90, Math.max(1, Number.parseInt(req.query.days, 10) || 7));
    const studentIds = (await User.distinct("_id", schoolStudentQuery(school, req.query.class, req.query.section))).slice(
      0,
      MAX_ANALYTICS_STUDENTS,
    );
    const analytics = await buildSchoolAnalytics(studentIds, { days });
    if (req.query.format === "csv") {
      const fileName = `school-analytics-${String(school).replace(/[^\w-]/g, "")}-${days}d.csv`;
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
      return res.send(`\uFEFF${analyticsCsv(analytics)}`);
    }
    return res.json({ success: true, data: analytics });
  } catch (error) {
    return sendError(res, error, "Unable to load school analytics");
  }
};
