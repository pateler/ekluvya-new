// new file. OTPs and profile PINs were stored and compared in plain text. New values
// are stored as bcrypt hashes; verifySecret accepts a stored plain value OR a hash, so codes issued
// before the switch keep working. Callers upgrade a plain stored value to a hash after a successful
// check (needsUpgrade). Plain comparison is constant-time.
import crypto from "crypto";
import bcrypt from "bcryptjs";

const BCRYPT_PREFIX = /^\$2[aby]\$\d{2}\$/;
const COST = 10;

export const isHashed = (stored) => typeof stored === "string" && BCRYPT_PREFIX.test(stored);

export const hashSecret = async (plain) => bcrypt.hash(String(plain), COST);

const safeEqual = (a, b) => {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
};

// Returns { ok, needsUpgrade }. needsUpgrade is true when the stored value matched in plain text.
export const verifySecret = async (plain, stored) => {
  if (plain === undefined || plain === null || stored === undefined || stored === null) {
    return { ok: false, needsUpgrade: false };
  }
  if (isHashed(stored)) {
    return { ok: await bcrypt.compare(String(plain), stored), needsUpgrade: false };
  }
  const ok = safeEqual(plain, stored);
  return { ok, needsUpgrade: ok };
};

// ---- Profile PINs ---------------------------------------------------------------------------
// profiles.PIN is a Number in the shared schema. New PINs go to profiles.pin_hash (bcrypt, select:
// false) and PIN is set to null; old numeric PINs still verify and are moved to pin_hash on the next
// successful check. PINs are compared as numbers, as before ("0123" and "123" are the same PIN).

export const normalizePin = (value) => {
  const digits = String(value ?? "").trim();
  if (!/^\d{1,8}$/.test(digits)) return null;
  return String(Number.parseInt(digits, 10));
};

// $set fields for a new PIN. Returns null when the PIN is not 1–8 digits.
export const pinUpdate = async (pin) => {
  const normalized = normalizePin(pin);
  if (normalized === null) return null;
  return { PIN: null, pin_hash: await hashSecret(normalized) };
};

// profile must include PIN and pin_hash (select "+pin_hash"). Returns { ok, upgrade }, where
// upgrade holds the $set to apply after a successful plain-number match.
export const checkPin = async (profile, submitted) => {
  const normalized = normalizePin(submitted);
  if (!profile || normalized === null) return { ok: false, upgrade: null };
  if (profile.pin_hash) {
    return { ok: await bcrypt.compare(normalized, profile.pin_hash), upgrade: null };
  }
  if (profile.PIN === null || profile.PIN === undefined || profile.PIN === "") {
    return { ok: false, upgrade: null };
  }
  const ok = String(Number(profile.PIN)) === normalized;
  return { ok, upgrade: ok ? await pinUpdate(normalized) : null };
};
