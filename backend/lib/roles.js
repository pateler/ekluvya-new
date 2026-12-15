// Account roles for role-based login and dashboards.
//
// users.role is optional: a user without it (every account created before roles
// existed, old app builds, users created by Studio) is a student. Studio's own
// roles_user / role_users data is separate and is not read or changed here.

export const ROLE = Object.freeze({
  STUDENT: "student",
  TEACHER: "teacher",
  PARENT: "parent",
  SCHOOL_ADMIN: "school_admin",
  ADMIN: "admin",
});

export const ROLES = Object.freeze(Object.values(ROLE));

// Roles that may create their own account (OTP / Google / email signup).
// Teachers, school admins and admins are created by an admin.
export const SELF_SIGNUP_ROLES = Object.freeze([ROLE.STUDENT, ROLE.PARENT]);

// Older spellings seen in the frontend and in Studio role slugs.
const ROLE_ALIASES = Object.freeze({
  schooladmin: ROLE.SCHOOL_ADMIN,
  "school-admin": ROLE.SCHOOL_ADMIN,
  "school admin": ROLE.SCHOOL_ADMIN,
  super_admin: ROLE.ADMIN,
  superadmin: ROLE.ADMIN,
});

const cleanRole = (value) => {
  if (typeof value !== "string") return "";
  const lowered = value.trim().toLowerCase();
  return ROLE_ALIASES[lowered] || lowered;
};

export const isValidRole = (value) => ROLES.includes(cleanRole(value));

// The role of a stored account. Missing or unknown values mean student.
export const normalizeRole = (value) => {
  const role = cleanRole(value);
  return ROLES.includes(role) ? role : ROLE.STUDENT;
};

export const getUserRole = (user) => normalizeRole(user?.role);

// The role a client asked to sign in or sign up as.
// Missing means student (current web build and mobile apps send no role).
// Anything else must be a known role: an unknown value is an error, not a student.
export const parseRequestedRole = (value) => {
  if (value === undefined || value === null || value === "") {
    return { role: ROLE.STUDENT, error: null };
  }
  const role = cleanRole(value);
  if (!ROLES.includes(role)) {
    return { role: null, error: "Invalid role" };
  }
  return { role, error: null };
};

// Non-student logins stay switched off until ROLE_LOGIN_ENABLED=true.
// Read per call because this module can load before dotenv.config().
export const isRoleLoginEnabled = () =>
  String(process.env.ROLE_LOGIN_ENABLED || "").toLowerCase() === "true";

// Only the new roles are gated; students and the existing school admins and
// admins always keep signing in as they do today.
export const GATED_LOGIN_ROLES = Object.freeze([ROLE.TEACHER, ROLE.PARENT]);

export const isRoleAllowedToLogin = (role) =>
  !GATED_LOGIN_ROLES.includes(normalizeRole(role)) || isRoleLoginEnabled();

// Whether an account may sign in through the role picked on the login screen.
// Platform admins may use the school admin entry.
export const roleMatchesSelection = (accountRole, selectedRole) => {
  const account = normalizeRole(accountRole);
  const selected = normalizeRole(selectedRole);
  return (
    account === selected ||
    (account === ROLE.ADMIN && selected === ROLE.SCHOOL_ADMIN)
  );
};

// Query condition matching accounts of one role. Students include accounts
// that have no role stored yet.
export const roleFilter = (role) => {
  const normalized = normalizeRole(role);
  if (normalized === ROLE.STUDENT) {
    return {
      $or: [
        { role: ROLE.STUDENT },
        { role: { $exists: false } },
        { role: null },
        { role: "" },
      ],
    };
  }
  return { role: normalized };
};

// Adds the role condition to a query without clobbering an $or already in it.
export const withRole = (query, role) => {
  const condition = roleFilter(role);
  if (!query || Object.keys(query).length === 0) return condition;
  return { $and: [query, condition] };
};
