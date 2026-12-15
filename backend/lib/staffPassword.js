// new file (audit phase 4). Username + password rules for the teacher/parent staff login.
//   username: lower-case, 4–32 characters of [a-z0-9._]
//   password: at least 10 characters, not the username, not a common password; bcryptjs cost 12
// Nothing here logs a password or a username.
import crypto from "node:crypto";
import bcrypt from "bcryptjs";

export const STAFF_ROLES = ["teacher", "parent"];
export const USERNAME_RE = /^[a-z0-9._]{4,32}$/;
export const BCRYPT_COST = 12;
export const MIN_PASSWORD = 10;
/** Local-only demo logins (scripts/seedStaffDemo.js). Their presence stops a production server (lib/staffDemo.js). */
export const DEMO_USERNAMES = ["demo.teacher", "demo.parent"];

export const normalizeUsername = (value) => (typeof value === "string" ? value.trim().toLowerCase() : "");
export const isValidUsername = (value) => USERNAME_RE.test(value);
/** Exact, case-insensitive match for a normalized username (the character set has no regex specials but "."). */
export const usernameQuery = (username) => ({ $regex: `^${username.replace(/\./g, "\\.")}$`, $options: "i" });

// The most common passwords and keyboard runs (lower-cased). Not exhaustive: a floor, not a guarantee.
const COMMON = new Set(
  [
    "password", "password1", "password12", "password123", "password@123", "password1234", "passw0rd", "p@ssw0rd", "p@ssword123",
    "1234567890", "0123456789", "12345678910", "1111111111", "0000000000", "9876543210", "1234512345", "1q2w3e4r5t", "1qaz2wsx3edc",
    "qwertyuiop", "qwerty1234", "qwerty12345", "qwerty@123", "asdfghjkl1", "asdfghjkl;", "zxcvbnm123", "iloveyou12", "iloveyou123",
    "welcome123", "welcome@123", "welcome1234", "admin12345", "admin@1234", "administrator", "letmein123", "changeme123", "changeme",
    "football123", "baseball123", "princess123", "sunshine123", "superman123", "trustno1234", "monkey12345", "dragon12345", "master12345",
    "india12345", "india@1234", "bharat1234", "ekluvya123", "ekluvya@123", "ekluvya1234", "teacher123", "teacher@123", "teacher1234",
    "parent1234", "parent@123", "student123", "student@123", "school1234", "school@123", "abcdefghij", "abcd123456", "abc1234567",
    "aaaaaaaaaa", "qwertyqwerty", "computer123", "internet123", "starwars123", "whatever123", "freedom1234", "pokemon1234",
  ].map((p) => p.toLowerCase()),
);

/** The first problem with a new password, or null. Messages are safe to show. */
export function passwordProblem(password, username = "") {
  if (typeof password !== "string" || password.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters.`;
  if (password.length > 128) return "Use at most 128 characters.";
  const lower = password.toLowerCase();
  if (username && lower === String(username).toLowerCase()) return "The password cannot be the username.";
  if (COMMON.has(lower)) return "This password is too common. Choose another.";
  if (/^(.)\1+$/.test(password)) return "This password is too easy to guess. Choose another.";
  return null;
}

export const hashPassword = (password) => bcrypt.hash(password, BCRYPT_COST);

// A real cost-12 hash of a random secret, made once: unknown usernames are checked against it so a
// wrong username takes as long as a wrong password.
let dummyHash = null;
const dummy = () => (dummyHash ??= bcrypt.hash(crypto.randomBytes(24).toString("hex"), BCRYPT_COST));

/** Always runs one bcrypt compare, against the account's hash or the dummy one. */
export async function verifyPassword(password, hash) {
  const target = typeof hash === "string" && hash.startsWith("$2") ? hash : await dummy();
  const ok = await bcrypt.compare(typeof password === "string" ? password : "", target);
  return ok && target === hash;
}

/** A random password that passes the policy: 14 characters, upper, lower, digit and symbol. */
export function generatePassword() {
  const sets = ["ABCDEFGHJKLMNPQRSTUVWXYZ", "abcdefghijkmnopqrstuvwxyz", "23456789", "@#%*?!"];
  const all = sets.join("");
  const pick = (chars) => chars[crypto.randomInt(chars.length)];
  const chars = [...sets.map(pick), ...Array.from({ length: 10 }, () => pick(all))];
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}
