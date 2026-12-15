// Calendar helpers on IST day strings "YYYY-MM-DD" (Asia/Kolkata is UTC+05:30 with no DST). Weeks run Monday to Sunday.
import { addDays } from "../../lib/istDay.js";

/** Monday of the week containing `day`. */
export const mondayOf = (day) => addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));

/** ISO-8601 week label "YYYY-Www" for a day (the week's Thursday decides the year). */
export function isoWeek(day) {
  const thursday = addDays(mondayOf(day), 3);
  const year = Number(thursday.slice(0, 4));
  const jan1 = `${year}-01-01`;
  const week = Math.floor((Date.parse(`${thursday}T00:00:00Z`) - Date.parse(`${mondayOf(addDays(jan1, 3))}T00:00:00Z`)) / (7 * 86400000)) + 1;
  return `${year}-W${String(week).padStart(2, "0")}`;
}

/** Monday of an ISO week label, or null when malformed. */
export function weekStart(label) {
  const m = /^(\d{4})-W(0[1-9]|[1-4]\d|5[0-3])$/.exec(String(label));
  if (!m) return null;
  const monday = addDays(mondayOf(`${m[1]}-01-04`), (Number(m[2]) - 1) * 7);
  return isoWeek(monday) === label ? monday : null;
}

export const weekDays = (monday) => Array.from({ length: 7 }, (_, i) => addDays(monday, i));
