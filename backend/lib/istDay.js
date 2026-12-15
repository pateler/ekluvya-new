// new file. Day keys for streaks, AI metering and reminders are India Standard Time
// calendar days (UTC+05:30, no DST), stored as "YYYY-MM-DD" strings.
const IST_OFFSET_MS = 330 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const istDay = (date = new Date()) =>
  new Date(new Date(date).getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);

// "2026-12-10", 1 -> "2026-12-11"
export const addDays = (day, n) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

// Whole days from day a to day b (b - a).
export const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS);

// Start of the IST day `day` as a UTC Date.
export const istDayStart = (day = istDay()) => new Date(Date.parse(`${day}T00:00:00Z`) - IST_OFFSET_MS);

// "HH:MM" wall-clock time in IST.
export const istTime = (date = new Date()) =>
  new Date(new Date(date).getTime() + IST_OFFSET_MS).toISOString().slice(11, 16);
