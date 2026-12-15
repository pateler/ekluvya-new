// Links between students and their teachers / parents (models/StudentLink.js) and the
// one-time codes a student gives a parent (models/StudentLinkCode.js).
//
// Who may create links:
//   admin         any student with any teacher / parent
//   school_admin  students and teacher / parent accounts of their own school_code
//   parent        only to themselves, by redeeming a code the student generated
// Every function throws LinkError (message + statusCode) for expected failures, so
// controllers can return error.statusCode / error.message as they are.
import crypto from "node:crypto";
import mongoose from "mongoose";
import User from "../models/User.js";
import StudentLink from "../models/StudentLink.js";
import StudentLinkCode from "../models/StudentLinkCode.js";
import { ROLE, getUserRole } from "../lib/roles.js";

export const LINK_TYPES = Object.freeze([ROLE.TEACHER, ROLE.PARENT]);
export const RELATIONS = Object.freeze(["mother", "father", "guardian", "other"]);
export const MAX_PARENTS_PER_STUDENT = 4;
export const MAX_CHILDREN_PER_PARENT = 6;
export const MAX_STUDENTS_PER_REQUEST = 500;
export const LINK_CODE_LENGTH = 8;
export const LINK_CODE_TTL_MS = 24 * 60 * 60 * 1000;
const LINK_CODE_MIN_INTERVAL_MS = 30 * 1000;
// No 0/O, 1/I/L: easy to read out and type.
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const INVALID_CODE = "This code is invalid or has expired. Ask your child for a new code.";

export class LinkError extends Error {
  constructor(message, statusCode = 422, details = undefined) {
    super(message);
    this.name = "LinkError";
    this.statusCode = statusCode;
    if (details !== undefined) this.details = details;
  }
}

const fail = (message, statusCode = 422, details) => {
  throw new LinkError(message, statusCode, details);
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const toObjectId = (value, name) => {
  if (value instanceof mongoose.Types.ObjectId) return value;
  if (typeof value !== "string" || !/^[a-f\d]{24}$/i.test(value)) {
    fail(`${name} is not a valid id`);
  }
  return new mongoose.Types.ObjectId(value);
};

const cleanText = (value, maxLength = 100) => {
  if (value === undefined || value === null) return null;
  const text = String(value).trim();
  return text === "" ? null : text.slice(0, maxLength);
};

const sameSchool = (a, b) => {
  const left = String(a || "").trim().toLowerCase();
  const right = String(b || "").trim().toLowerCase();
  return left !== "" && left === right;
};

const isArchived = (user) => user?.is_archived === 1 || user?.is_archived === true;

const parseRelation = (value) => {
  const relation = cleanText(value, 20)?.toLowerCase() ?? null;
  if (relation !== null && !RELATIONS.includes(relation)) {
    fail(`relation must be one of: ${RELATIONS.join(", ")}`);
  }
  return relation;
};

const parseLinkType = (value) => {
  if (!LINK_TYPES.includes(value)) fail(`link type must be one of: ${LINK_TYPES.join(", ")}`);
  return value;
};

const USER_FIELDS = "role school_code class section is_archived is_active first_name last_name";
const ROLE_NAME = { [ROLE.TEACHER]: "Teacher", [ROLE.PARENT]: "Parent" };

// Public shape of a link. Never includes contact details.
export const serializeLink = (link) => ({
  id: String(link._id),
  student_id: String(link.student_id),
  linked_user_id: String(link.linked_user_id),
  link_type: link.link_type,
  status: link.status,
  school_code: link.school_code ?? null,
  class: link.class ?? null,
  section: link.section ?? null,
  subject: link.subject ?? null,
  relation: link.relation ?? null,
  source: link.source,
  created_at: link.created_at ?? null,
  revoked_at: link.revoked_at ?? null,
});

// Upserts one link per (student, linked user, type). Existing links are re-activated
// and their class details updated; source / created_by stay as first recorded.
const upsertLinks = async (ops) => {
  if (!ops.length) return { created: 0, updated: 0 };
  const run = () => StudentLink.bulkWrite(ops, { ordered: false });
  let result;
  try {
    result = await run();
  } catch (error) {
    // Two requests created the same link at once: the retry now matches it.
    if (error?.code !== 11000 && !error?.writeErrors?.every?.((e) => e.code === 11000)) throw error;
    result = await run();
  }
  return { created: result.upsertedCount, updated: result.modifiedCount };
};

const linkUpsertOp = ({ studentId, linkedUserId, linkType, fields, source, actor }) => ({
  updateOne: {
    filter: { student_id: studentId, linked_user_id: linkedUserId, link_type: linkType },
    update: {
      $set: {
        ...fields,
        status: "active",
        revoked_by: null,
        revoked_at: null,
        revoke_reason: null,
      },
      $setOnInsert: {
        source,
        created_by: actor?._id ?? null,
        created_by_role: actor ? getUserRole(actor) : null,
      },
    },
    upsert: true,
  },
});

const countActive = (match) => StudentLink.countDocuments({ ...match, status: "active" });

// Active parent counts for the given students: Map(studentId -> count).
const activeParentCounts = async (studentIds) => {
  const rows = await StudentLink.aggregate([
    { $match: { student_id: { $in: studentIds }, link_type: ROLE.PARENT, status: "active" } },
    { $group: { _id: "$student_id", count: { $sum: 1 } } },
  ]);
  return new Map(rows.map((r) => [String(r._id), r.count]));
};

// ---------------------------------------------------------------------------
// Admin / school admin: create and revoke links
// ---------------------------------------------------------------------------

/**
 * Links students to one teacher or parent. All-or-nothing validation: if any student
 * is not valid nothing is written and error.details lists the problem ids.
 *
 * @param {object} p
 * @param {object} p.actor          signed-in admin / school_admin (req.user)
 * @param {"teacher"|"parent"} p.linkType
 * @param {string} p.linkedUserId   the teacher's / parent's user id
 * @param {string[]} p.studentIds
 * @param {string} [p.className]    teacher links: class taught (default: the student's class)
 * @param {string} [p.section]      teacher links: section (default: the student's section)
 * @param {string} [p.subject]      teacher links
 * @param {string} [p.relation]     parent links: mother | father | guardian | other
 * @param {"school_admin"|"admin"|"bulk_import"} [p.source]
 */
export const createLinks = async ({
  actor,
  linkType,
  linkedUserId,
  studentIds,
  className,
  section,
  subject,
  relation,
  source,
}) => {
  const actorRole = getUserRole(actor);
  if (![ROLE.ADMIN, ROLE.SCHOOL_ADMIN].includes(actorRole)) {
    fail("You do not have access to this area", 403);
  }
  const type = parseLinkType(linkType);
  const linkedId = toObjectId(linkedUserId, "linked user id");
  const parentRelation = type === ROLE.PARENT ? parseRelation(relation) : null;
  const linkSource =
    source === "bulk_import" ? "bulk_import" : actorRole === ROLE.ADMIN ? "admin" : "school_admin";

  if (!Array.isArray(studentIds) || studentIds.length === 0) fail("Select at least one student");
  const uniqueIds = [...new Set(studentIds.map(String))];
  if (uniqueIds.length > MAX_STUDENTS_PER_REQUEST) {
    fail(`At most ${MAX_STUDENTS_PER_REQUEST} students can be linked at once`);
  }
  const studentObjectIds = uniqueIds.map((id) => toObjectId(id, "student id"));

  const isSchoolAdmin = actorRole === ROLE.SCHOOL_ADMIN;
  if (isSchoolAdmin && !cleanText(actor.school_code)) {
    fail("Your account is not assigned to a school", 403);
  }

  const linkedUser = await User.findById(linkedId).select(USER_FIELDS).lean();
  if (
    !linkedUser ||
    isArchived(linkedUser) ||
    getUserRole(linkedUser) !== type ||
    (isSchoolAdmin && !sameSchool(actor.school_code, linkedUser.school_code))
  ) {
    fail(`${ROLE_NAME[type]} account not found`, 404);
  }

  const students = await User.find({ _id: { $in: studentObjectIds } }).select(USER_FIELDS).lean();
  const byId = new Map(students.map((s) => [String(s._id), s]));
  const invalid = uniqueIds.filter((id) => {
    const student = byId.get(id);
    return (
      !student ||
      isArchived(student) ||
      getUserRole(student) !== ROLE.STUDENT ||
      (isSchoolAdmin && !sameSchool(actor.school_code, student.school_code))
    );
  });
  if (invalid.length) {
    fail(`${invalid.length} selected student(s) could not be found`, 422, { invalid_student_ids: invalid });
  }

  if (type === ROLE.PARENT) {
    const alreadyLinked = new Set(
      (
        await StudentLink.find({
          linked_user_id: linkedId,
          link_type: ROLE.PARENT,
          status: "active",
        })
          .select("student_id")
          .lean()
      ).map((l) => String(l.student_id)),
    );
    const newIds = studentObjectIds.filter((id) => !alreadyLinked.has(String(id)));
    if (alreadyLinked.size + newIds.length > MAX_CHILDREN_PER_PARENT) {
      fail(`A parent can be linked to at most ${MAX_CHILDREN_PER_PARENT} students`, 409);
    }
    const parentCounts = await activeParentCounts(newIds);
    const full = newIds.map(String).filter((id) => (parentCounts.get(id) || 0) >= MAX_PARENTS_PER_STUDENT);
    if (full.length) {
      fail(
        `A student can have at most ${MAX_PARENTS_PER_STUDENT} linked parents`,
        409,
        { full_student_ids: full },
      );
    }
  }

  const ops = studentObjectIds.map((studentId) => {
    const student = byId.get(String(studentId));
    const fields =
      type === ROLE.TEACHER
        ? {
            school_code: cleanText(student.school_code),
            class: cleanText(className) ?? cleanText(student.class),
            section: cleanText(section) ?? cleanText(student.section),
            subject: cleanText(subject),
          }
        : { relation: parentRelation };
    return linkUpsertOp({ studentId, linkedUserId: linkedId, linkType: type, fields, source: linkSource, actor });
  });

  const { created, updated } = await upsertLinks(ops);
  return {
    requested: uniqueIds.length,
    created,
    updated,
    unchanged: uniqueIds.length - created - updated,
  };
};

/**
 * Revokes a link. Allowed for:
 *   admin; school_admin of the student's school; the parent of a parent link;
 *   the student of a parent link (a student may remove a parent, not a teacher).
 * Any other caller gets the same 404 as a missing link. Revoking twice is a no-op.
 */
export const revokeLink = async ({ actor, linkId, reason }) => {
  const id = toObjectId(linkId, "link id");
  const link = await StudentLink.findById(id).lean();
  if (!link) fail("Link not found", 404);

  const actorRole = getUserRole(actor);
  const actorId = String(actor?._id);
  let allowed = false;
  if (actorRole === ROLE.ADMIN) {
    allowed = true;
  } else if (actorRole === ROLE.SCHOOL_ADMIN) {
    const student = await User.findById(link.student_id).select("school_code").lean();
    allowed = sameSchool(actor.school_code, student?.school_code ?? link.school_code);
  } else if (link.link_type === ROLE.PARENT) {
    allowed =
      (actorRole === ROLE.PARENT && String(link.linked_user_id) === actorId) ||
      (actorRole === ROLE.STUDENT && String(link.student_id) === actorId);
  }
  if (!allowed) fail("Link not found", 404);

  if (link.status === "revoked") return serializeLink(link);

  const updated = await StudentLink.findOneAndUpdate(
    { _id: id, status: { $ne: "revoked" } },
    {
      $set: {
        status: "revoked",
        revoked_by: actor._id,
        revoked_at: new Date(),
        revoke_reason: cleanText(reason, 300),
      },
    },
    { returnDocument: "after", lean: true },
  );
  return serializeLink(updated || link);
};

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

/**
 * Ids of the students a teacher / parent is actively linked to (ObjectIds, unique).
 * Optional class / section narrow teacher links.
 */
export const listStudentIdsFor = async ({ linkedUserId, linkType, className, section }) => {
  const query = {
    linked_user_id: toObjectId(String(linkedUserId), "linked user id"),
    link_type: parseLinkType(linkType),
    status: "active",
  };
  const cls = cleanText(className);
  const sec = cleanText(section);
  if (cls) query.class = cls;
  if (sec) query.section = sec;
  return StudentLink.distinct("student_id", query);
};

/**
 * A student's active teachers and parents, with names only (for the student's
 * "Parents & Teachers" settings).
 */
export const listLinksForStudent = async (studentId) => {
  const links = await StudentLink.find({
    student_id: toObjectId(String(studentId), "student id"),
    status: "active",
  })
    .sort({ link_type: 1, created_at: 1 })
    .lean();
  const people = await User.find({ _id: { $in: links.map((l) => l.linked_user_id) } })
    .select("first_name last_name")
    .lean();
  const names = new Map(people.map((p) => [String(p._id), p]));
  return links.map((link) => {
    const person = names.get(String(link.linked_user_id));
    return {
      ...serializeLink(link),
      first_name: person?.first_name ?? null,
      last_name: person?.last_name ?? null,
    };
  });
};

// ---------------------------------------------------------------------------
// Link codes: student generates, parent redeems
// ---------------------------------------------------------------------------

const normalizeCode = (value) => String(value ?? "").toUpperCase().replace(/[\s-]/g, "");
const hashCode = (code) => crypto.createHash("sha256").update(code).digest("hex");
const randomCode = () =>
  Array.from({ length: LINK_CODE_LENGTH }, () => CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)]).join("");

/**
 * Creates a new code for the signed-in student. Any unused earlier code of the
 * student stops working. The plain code is returned once and never stored.
 */
export const generateCode = async ({ student }) => {
  if (getUserRole(student) !== ROLE.STUDENT || isArchived(student)) {
    fail("Only student accounts can create a parent link code", 403);
  }
  const studentId = student._id;

  const latest = await StudentLinkCode.findOne({ student_id: studentId })
    .sort({ created_at: -1 })
    .select("created_at")
    .lean();
  if (latest?.created_at && Date.now() - new Date(latest.created_at).getTime() < LINK_CODE_MIN_INTERVAL_MS) {
    fail("Please wait a few seconds before creating another code", 429);
  }

  await StudentLinkCode.deleteMany({ student_id: studentId, used_at: null });

  const expiresAt = new Date(Date.now() + LINK_CODE_TTL_MS);
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = randomCode();
    try {
      await StudentLinkCode.create({ code_hash: hashCode(code), student_id: studentId, expires_at: expiresAt });
      return { code, expires_at: expiresAt };
    } catch (error) {
      if (error?.code !== 11000) throw error; // same code already exists: try another
    }
  }
  throw new Error("Could not create a unique link code");
};

/**
 * The signed-in parent redeems a student's code and becomes linked to that student.
 * The code is consumed atomically, so it works once even under concurrent requests.
 * Redeeming a code for a student the parent is already linked to returns
 * already_linked: true and leaves the code unused.
 */
export const redeemCode = async ({ parent, code, relation }) => {
  if (getUserRole(parent) !== ROLE.PARENT || isArchived(parent)) {
    fail("Only parent accounts can use a link code", 403);
  }
  const parentRelation = parseRelation(relation);

  const normalized = normalizeCode(code);
  const pattern = new RegExp(`^[${CODE_ALPHABET}]{${LINK_CODE_LENGTH}}$`);
  if (!pattern.test(normalized)) fail(INVALID_CODE);
  const codeHash = hashCode(normalized);

  const now = new Date();
  const codeDoc = await StudentLinkCode.findOne({
    code_hash: codeHash,
    used_at: null,
    expires_at: { $gt: now },
  }).lean();
  if (!codeDoc) fail(INVALID_CODE);

  const student = await User.findById(codeDoc.student_id).select(USER_FIELDS).lean();
  if (!student || isArchived(student) || getUserRole(student) !== ROLE.STUDENT) fail(INVALID_CODE);

  const studentSummary = {
    id: String(student._id),
    first_name: student.first_name ?? null,
    last_name: student.last_name ?? null,
  };

  const existing = await StudentLink.findOne({
    student_id: student._id,
    linked_user_id: parent._id,
    link_type: ROLE.PARENT,
    status: "active",
  }).lean();
  if (existing) return { already_linked: true, student: studentSummary, link: serializeLink(existing) };

  if ((await countActive({ linked_user_id: parent._id, link_type: ROLE.PARENT })) >= MAX_CHILDREN_PER_PARENT) {
    fail(`A parent can be linked to at most ${MAX_CHILDREN_PER_PARENT} students`, 409);
  }
  if ((await countActive({ student_id: student._id, link_type: ROLE.PARENT })) >= MAX_PARENTS_PER_STUDENT) {
    fail(`This student already has ${MAX_PARENTS_PER_STUDENT} linked parents`, 409);
  }

  // Consume the code: only one request can win this update.
  const consumed = await StudentLinkCode.findOneAndUpdate(
    { _id: codeDoc._id, used_at: null, expires_at: { $gt: now } },
    { $set: { used_at: now, used_by: parent._id } },
    { returnDocument: "after", lean: true },
  );
  if (!consumed) fail(INVALID_CODE);

  await upsertLinks([
    linkUpsertOp({
      studentId: student._id,
      linkedUserId: parent._id,
      linkType: ROLE.PARENT,
      fields: { relation: parentRelation },
      source: "link_code",
      actor: parent,
    }),
  ]);

  const link = await StudentLink.findOne({
    student_id: student._id,
    linked_user_id: parent._id,
    link_type: ROLE.PARENT,
  }).lean();
  return { already_linked: false, student: studentSummary, link: serializeLink(link) };
};
