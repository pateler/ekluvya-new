// new file. JS port of the conversion helpers in server/src/lib/roles.ts, for the
// /api/v1 code. Two spellings exist for one role:
//   app role ('schoolAdmin'): JWT claim, API responses, SiteUser getter
//   stored role ('school_admin'): users.role, which the old site still queries
// Old code keeps using lib/roles.js (stored spelling). Convert at the boundary.

const ROLE_BY_SPELLING = {
  student: "student",
  parent: "parent",
  teacher: "teacher",
  admin: "admin",
  school_admin: "schoolAdmin",
  schooladmin: "schoolAdmin",
  "school-admin": "schoolAdmin",
  "school admin": "schoolAdmin",
  super_admin: "admin",
  superadmin: "admin",
};

const parse = (value) =>
  typeof value === "string" ? ROLE_BY_SPELLING[value.trim().toLowerCase()] : undefined;

// App role of any stored value; missing or unknown means student (old rule).
export const toAppRole = (value) => parse(value) || "student";
