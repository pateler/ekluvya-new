// Role and relationship checks for the role-based dashboards.
// Use after protect (middleware/authMiddleware.js) or isAuth() (services/authService.js),
// which load the signed-in user into req.user.
import mongoose from "mongoose";
import User from "../models/User.js";
import StudentLink from "../models/StudentLink.js";
import { ROLE, normalizeRole, getUserRole, isValidRole } from "../lib/roles.js";

const notFound = (res) =>
  res.status(404).json({ success: false, message: "Student not found" });

const sameSchool = (a, b) => {
  const left = String(a || "").trim().toLowerCase();
  const right = String(b || "").trim().toLowerCase();
  return left !== "" && left === right;
};

const isArchived = (user) => user?.is_archived === 1 || user?.is_archived === true;

// Allows only the given roles. A user without a stored role is a student.
// Unknown role names are a programming error: they are refused at startup.
export const requireRole = (...roles) => {
  const unknown = roles.filter((role) => !isValidRole(role));
  if (unknown.length) {
    throw new Error(`requireRole: unknown role(s) ${unknown.join(", ")}`);
  }
  const allowed = roles.map(normalizeRole);
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Not authorized, user not found",
      });
    }
    if (!allowed.includes(getUserRole(req.user))) {
      return res.status(403).json({
        success: false,
        message: "You do not have access to this area",
      });
    }
    return next();
  };
};

// For features meant only for student accounts (watching, profiles, tests,
// payments). Inactive unless ENFORCE_STUDENT_ONLY_ROUTES=true, so it can be
// switched off if a client breaks. Place it AFTER the route's auth middleware:
// with no signed-in user it lets the request through (guest flows such as
// assessment saving keep working; protected routes are already refused earlier).
export const studentOnly = (req, res, next) => {
  if (String(process.env.ENFORCE_STUDENT_ONLY_ROUTES || "").trim().toLowerCase() !== "true") {
    return next();
  }
  if (!req.user) return next();
  if (getUserRole(req.user) !== ROLE.STUDENT) {
    return res.status(403).json({
      success: false,
      message: "This feature is for student accounts",
    });
  }
  return next();
};

// added for new (Phase 6) routes only. Same check as studentOnly, but ON by
// default: ENFORCE_STUDENT_ONLY_NEW_ROUTES=false switches it off. Old routes keep studentOnly
// (OFF unless ENFORCE_STUDENT_ONLY_ROUTES=true) so old clients are not affected.
// Unlike studentOnly, a request without a signed-in user is refused.
export const studentOnlyStrict = (req, res, next) => {
  if (String(process.env.ENFORCE_STUDENT_ONLY_NEW_ROUTES || "true").trim().toLowerCase() === "false") {
    return next();
  }
  if (!req.user) {
    return res.status(401).json({ success: false, message: "Not authorized, user not found" });
  }
  if (getUserRole(req.user) !== ROLE.STUDENT) {
    return res.status(403).json({
      success: false,
      message: "This feature is for student accounts",
    });
  }
  return next();
};

// ---------------------------------------------------------------------------
// School reports
// ---------------------------------------------------------------------------

// Id of the Studio "schooladmin" role, looked up once (only cached when found).
let studioSchoolAdminRoleId = null;
const getStudioSchoolAdminRoleId = async () => {
  if (studioSchoolAdminRoleId) return studioSchoolAdminRoleId;
  const role = await mongoose.connection
    .collection("roles")
    .findOne({ slug: "schooladmin" }, { projection: { _id: 1 } });
  if (role) studioSchoolAdminRoleId = String(role._id);
  return studioSchoolAdminRoleId;
};

// An account with no role stored yet that Studio marks as school admin
// (users.roles_user -> roles.slug "schooladmin"), the same rule the role migration
// uses. Lets the existing school admin keep working before the migration runs.
const isLegacySchoolAdmin = async (user) => {
  if (isValidRole(user?.role)) return false;
  const roleId = await getStudioSchoolAdminRoleId();
  if (!roleId) return false;
  // roles_user is not in models/User.js, so it is read from the collection.
  const raw = await mongoose.connection
    .collection("users")
    .findOne({ _id: user._id }, { projection: { roles_user: 1 } });
  return (Array.isArray(raw?.roles_user) ? raw.roles_user : []).some(
    (entry) => String(entry?.role_id) === roleId,
  );
};

// For the school usage reports. Allows admins (any school) and school admins (own
// school only, including legacy ones, see above). For a school admin the query's
// school_code is replaced by their own and school_name is dropped, so the client
// cannot ask for another school. Use after protect.
export const requireSchoolReportAccess = async (req, res, next) => {
  try {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Not authorized, user not found",
      });
    }

    const role = getUserRole(req.user);
    if (role === ROLE.ADMIN) return next();

    const isSchoolAdmin =
      role === ROLE.SCHOOL_ADMIN || (await isLegacySchoolAdmin(req.user));
    if (!isSchoolAdmin) {
      return res.status(403).json({
        success: false,
        message: "You do not have access to this area",
      });
    }

    const ownSchool = String(req.user.school_code || "").trim();
    if (!ownSchool) {
      return res.status(403).json({
        success: false,
        message: "Your account is not assigned to a school",
      });
    }

    // Express 5 parses req.query through a getter on every access, so the pinned
    // copy is set as an own property of this request.
    const { school_name: _ignored, ...query } = req.query || {};
    Object.defineProperty(req, "query", {
      value: { ...query, school_code: ownSchool },
      writable: true,
      configurable: true,
      enumerable: true,
    });
    return next();
  } catch (error) {
    console.error("School report access check error:", error);
    return res.status(500).json({
      success: false,
      message: "Error checking access",
    });
  }
};

// Allows access to the student in req.params.studentId when the signed-in user is:
//   admin: any student
//   school_admin: a student of the same school_code
//   teacher / parent: linked to the student by an active link of linkType
// Every refusal is the same 404, so the response never reveals whether a student exists.
// On success the student (without password fields) is in req.student.
export const requireStudentAccess = (linkType) => {
  if (!["teacher", "parent"].includes(linkType)) {
    throw new Error(`requireStudentAccess: unknown link type "${linkType}"`);
  }

  return async (req, res, next) => {
    try {
      if (!req.user) {
        return res.status(401).json({
          success: false,
          message: "Not authorized, user not found",
        });
      }

      const studentId = String(req.params.studentId || "");
      if (!mongoose.isValidObjectId(studentId)) return notFound(res);

      const student = await User.findById(studentId)
        .select(
          "-password -temp_password -passwordResetToken -passwordResetExpires",
        )
        .lean();
      if (
        !student ||
        isArchived(student) ||
        getUserRole(student) !== ROLE.STUDENT
      ) {
        return notFound(res);
      }

      const role = getUserRole(req.user);
      let allowed = false;

      if (role === ROLE.ADMIN) {
        allowed = true;
      } else if (role === ROLE.SCHOOL_ADMIN) {
        allowed = sameSchool(req.user.school_code, student.school_code);
      } else if (role === linkType) {
        allowed = Boolean(
          await StudentLink.exists({
            student_id: student._id,
            linked_user_id: req.user._id,
            link_type: linkType,
            status: "active",
          }),
        );
      }

      if (!allowed) return notFound(res);

      req.student = student;
      return next();
    } catch (error) {
      console.error("Student access check error:", error);
      return res.status(500).json({
        success: false,
        message: "Error checking student access",
      });
    }
  };
};
