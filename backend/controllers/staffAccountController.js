// new file (audit phase 4). Admin-only provisioning of TEACHER and PARENT username logins
// ("Teacher and parent accounts" in the admin console). Mounted at /api/admin/staff-accounts:
//   GET    /                       list (role, q, page); open password-reset requests per account
//   POST   /                       create { role, firstName, lastName?, username, phone?, teacher?, parent? }
//   POST   /:id/reset-password     new generated password (returned once), must change it at next sign-in
//   PUT    /:id/disable            { disabled: true|false } disable (ends every session) or enable again
// A teacher gets a TeacherAssignment (school, class, section, subject?); a parent gets parent StudentLinks to
// existing student accounts. The generated password is in the response once and is never stored or logged in
// clear. Every action writes a StaffAccountAudit row (ids only).
import crypto from "node:crypto";
import mongoose from "mongoose";
import User from "../models/User.js";
import UserDevice from "../models/UserDevice.js";
import TeacherAssignment from "../models/TeacherAssignment.js";
import StudentLink from "../models/StudentLink.js";
import PasswordResetRequest from "../models/PasswordResetRequest.js";
import StaffAccountAudit from "../models/StaffAccountAudit.js";
import { getUserRole } from "../lib/roles.js";
import { STAFF_ROLES, generatePassword, hashPassword, isValidUsername, normalizeUsername, usernameQuery } from "../lib/staffPassword.js";
import { clearUsername } from "../lib/staffLockout.js";
import { hashIp } from "../services/accessAuditService.js";

const fail = (res, status, message) => res.status(status).json({ success: false, message });
const text = (v, max = 60) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const PHONE_RE = /^[6-9]\d{9}$/;
const phoneOf = (v) => {
  const digits = String(v ?? "").replace(/\D/g, "");
  return digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
};
const maskPhone = (p) => (p ? `${"•".repeat(Math.max(0, String(p).length - 4))}${String(p).slice(-4)}` : null);
const noStore = (res) => res.set("Cache-Control", "no-store");
// The old `password` field (B2B admission login) gets an unusable random hash, so that login answers
// "Invalid username or password" for these usernames instead of "No password set for this account".
const unusableOldPassword = () => hashPassword(crypto.randomBytes(32).toString("hex"));

const audit = (req, target, action, links = 0) =>
  StaffAccountAudit.create({
    actorId: req.user._id,
    actorRole: getUserRole(req.user),
    targetId: target._id,
    targetRole: getUserRole(target),
    action,
    links,
    ipHash: hashIp(req.ip),
  });

const staffFilter = { role: { $in: STAFF_ROLES }, passwordHash: { $exists: true } };

async function findStaff(id) {
  if (!mongoose.isValidObjectId(id)) return null;
  return User.findOne({ _id: id, ...staffFilter }).lean();
}

function view(u, extra = {}) {
  return {
    id: String(u._id),
    role: getUserRole(u),
    name: [u.first_name, u.last_name].filter(Boolean).join(" ") || u.name || "",
    username: u.username,
    phone: maskPhone(u.phone),
    disabled: u.is_active === 0 || u.is_active === false,
    mustChangePassword: Boolean(u.mustChangePassword),
    lockedUntil: u.lockedUntil && new Date(u.lockedUntil) > new Date() ? u.lockedUntil : null,
    isSample: Boolean(u.isSample),
    createdAt: u.created_at || u.createdAt || u._id.getTimestamp(),
    ...extra,
  };
}

export const listStaffAccounts = async (req, res) => {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
    const and = [staffFilter];
    if (STAFF_ROLES.includes(req.query.role)) and.push({ role: req.query.role });
    const q = text(req.query.q, 40).toLowerCase();
    if (q) {
      const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      and.push({ $or: [{ username: rx }, { first_name: rx }, { last_name: rx }] });
    }
    const filter = { $and: and };
    const [rows, total] = await Promise.all([
      User.find(filter).sort({ _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      User.countDocuments(filter),
    ]);
    const ids = rows.map((r) => r._id);
    const [open, assignments, links] = await Promise.all([
      PasswordResetRequest.aggregate([{ $match: { userId: { $in: ids }, status: "open" } }, { $group: { _id: "$userId", n: { $sum: 1 } } }]),
      TeacherAssignment.find({ teacherId: { $in: ids }, active: true }).select("teacherId schoolId classLevel section subjectName").lean(),
      StudentLink.aggregate([{ $match: { linked_user_id: { $in: ids }, link_type: "parent", status: "active" } }, { $group: { _id: "$linked_user_id", n: { $sum: 1 } } }]),
    ]);
    const openBy = new Map(open.map((o) => [String(o._id), o.n]));
    const linkBy = new Map(links.map((l) => [String(l._id), l.n]));
    const items = rows.map((u) =>
      view(u, {
        resetRequested: openBy.get(String(u._id)) > 0,
        classes: assignments
          .filter((a) => String(a.teacherId) === String(u._id))
          .map((a) => ({ school: a.schoolId, classLevel: a.classLevel, section: a.section || "", subject: a.subjectName || null })),
        children: linkBy.get(String(u._id)) ?? 0,
      }),
    );
    noStore(res);
    return res.json({ success: true, data: { items, pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) } } });
  } catch (error) {
    console.error("listStaffAccounts:", error.message);
    return fail(res, 500, "Unable to load accounts");
  }
};

export const createStaffAccount = async (req, res) => {
  try {
    const body = req.body ?? {};
    const role = String(body.role ?? "");
    if (!STAFF_ROLES.includes(role)) return fail(res, 422, "role must be teacher or parent");
    const firstName = text(body.firstName);
    if (!firstName) return fail(res, 422, "First name is required");
    const lastName = text(body.lastName);
    const username = normalizeUsername(body.username);
    if (!isValidUsername(username)) return fail(res, 422, "Username must be 4-32 lower-case letters, digits, dots or underscores");
    const phone = body.phone ? phoneOf(body.phone) : "";
    if (phone && !PHONE_RE.test(phone)) return fail(res, 422, "Enter a valid 10-digit mobile number");

    // Teacher: the class to assign. Parent: the students to link (ids or mobile numbers of student accounts).
    let assignment = null;
    let students = [];
    if (role === "teacher") {
      const t = body.teacher ?? {};
      assignment = { schoolId: text(t.schoolCode, 40), classLevel: text(t.classLevel, 20), section: text(t.section, 10).toUpperCase(), subjectName: text(t.subjectName, 40) || null };
      if (!assignment.schoolId || !assignment.classLevel) return fail(res, 422, "School code and class are required for a teacher");
    } else {
      const p = body.parent ?? {};
      const ids = (Array.isArray(p.studentIds) ? p.studentIds : []).filter((v) => mongoose.isValidObjectId(v)).slice(0, 10);
      const phones = (Array.isArray(p.studentPhones) ? p.studentPhones : []).map(phoneOf).filter((v) => PHONE_RE.test(v)).slice(0, 10);
      const wanted = ids.length + phones.length;
      if (!wanted) return fail(res, 422, "Link at least one student (student id or mobile number)");
      const studentRole = { $or: [{ role: "student" }, { role: { $exists: false } }, { role: null }] };
      students = await User.find({ $and: [studentRole, { $or: [{ _id: { $in: ids } }, { phone: { $in: phones } }] }, { is_archived: { $nin: [1, true] } }] })
        .select("_id")
        .limit(20)
        .lean();
      if (!students.length) return fail(res, 422, "No student account matches the ids or mobile numbers given");
    }

    if (await User.exists({ username: usernameQuery(username) })) return fail(res, 409, "This username is already taken");
    if (phone && (await User.exists({ phone, role }))) return fail(res, 409, `A ${role} account with this mobile number already exists`);

    const password = generatePassword();
    const now = new Date();
    const user = await User.create({
      username,
      role,
      first_name: firstName,
      last_name: lastName,
      ...(phone ? { phone, is_phone_verified: 0 } : {}),
      passwordHash: await hashPassword(password),
      password: await unusableOldPassword(),
      mustChangePassword: true,
      passwordChangedAt: now,
      failedLoginCount: 0,
      authProvider: "local",
      is_active: 1,
      is_archived: 0,
      created_at: now,
      updated_at: now,
    });

    let links = 0;
    if (assignment) {
      await TeacherAssignment.create({ teacherId: user._id, ...assignment, active: true, validFrom: now });
      links = 1;
    } else {
      for (const s of students) {
        await StudentLink.updateOne(
          { student_id: s._id, linked_user_id: user._id, link_type: "parent" },
          { $set: { status: "active", source: "admin", created_by: req.user._id, created_by_role: getUserRole(req.user) } },
          { upsert: true },
        );
      }
      links = students.length;
    }
    await audit(req, user.toObject(), "create", links);
    noStore(res);
    return res.status(201).json({ success: true, data: { account: view(user.toObject()), password, links } });
  } catch (error) {
    console.error("createStaffAccount:", error.message);
    return fail(res, 500, "Unable to create the account");
  }
};

export const resetStaffPassword = async (req, res) => {
  try {
    const user = await findStaff(req.params.id);
    if (!user) return fail(res, 404, "Account not found");
    const password = generatePassword();
    await User.updateOne(
      { _id: user._id },
      { $set: { passwordHash: await hashPassword(password), mustChangePassword: true, passwordChangedAt: new Date(), failedLoginCount: 0, updated_at: new Date() }, $unset: { lockedUntil: 1 } },
    );
    clearUsername(user.username);
    // The old password no longer works anywhere: end every session.
    await UserDevice.updateMany({ user_id: user._id, is_active: true }, { $set: { is_active: false, logged_out_at: new Date(), logout_reason: "password_reset_by_admin" } });
    await PasswordResetRequest.updateMany({ userId: user._id, status: "open" }, { $set: { status: "done", resolvedBy: req.user._id, resolvedAt: new Date() } });
    await audit(req, user, "reset_password");
    noStore(res);
    return res.json({ success: true, data: { account: view({ ...user, mustChangePassword: true, lockedUntil: null }), password } });
  } catch (error) {
    console.error("resetStaffPassword:", error.message);
    return fail(res, 500, "Unable to reset the password");
  }
};

export const setStaffDisabled = async (req, res) => {
  try {
    const user = await findStaff(req.params.id);
    if (!user) return fail(res, 404, "Account not found");
    const disabled = req.body?.disabled !== false;
    await User.updateOne({ _id: user._id }, { $set: { is_active: disabled ? 0 : 1, updated_at: new Date() } });
    if (disabled) {
      await UserDevice.updateMany({ user_id: user._id, is_active: true }, { $set: { is_active: false, logged_out_at: new Date(), logout_reason: "disabled_by_admin" } });
    }
    await audit(req, user, disabled ? "disable" : "enable");
    return res.json({ success: true, data: { account: view({ ...user, is_active: disabled ? 0 : 1 }) } });
  } catch (error) {
    console.error("setStaffDisabled:", error.message);
    return fail(res, 500, "Unable to update the account");
  }
};
