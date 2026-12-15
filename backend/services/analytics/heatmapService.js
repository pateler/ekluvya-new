// 30-day activity heatmap with 4 intensity levels from the quartiles of the non-zero days (0 = no activity).
import { addDays } from "../../lib/istDay.js";

const quantile = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];

/** minutesByDay: Map or object day -> minutes. Returns [{ day, minutes, level 0..4 }] oldest first, ending today. */
export function heatmap(minutesByDay, today, days = 30) {
  const get = (d) => Math.max(0, Math.round((minutesByDay instanceof Map ? minutesByDay.get(d) : minutesByDay?.[d]) ?? 0));
  const range = Array.from({ length: days }, (_, i) => addDays(today, i - (days - 1)));
  const active = range.map(get).filter((m) => m > 0).sort((a, b) => a - b);
  const cuts = active.length ? [quantile(active, 0.25), quantile(active, 0.5), quantile(active, 0.75)] : [0, 0, 0];
  const level = (m) => (m <= 0 ? 0 : m <= cuts[0] ? 1 : m <= cuts[1] ? 2 : m <= cuts[2] ? 3 : 4);
  return range.map((day) => ({ day, minutes: get(day), level: level(get(day)) }));
}
export const activeDays = (map) => map.filter((d) => d.minutes > 0).length;
