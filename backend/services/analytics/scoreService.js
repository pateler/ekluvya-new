// Scores are percentages 0..100. Results may carry `percentage`, or correct/total (also accepted as percent).
const clamp = (n) => Math.max(0, Math.min(100, n));
export const mean = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null);
export const round = (n, places = 0) => (n === null || n === undefined ? null : Number(n.toFixed(places)));

/** Percentage of one result or null when it cannot be computed. */
export function normalize(r) {
  if (r === null || r === undefined) return null;
  if (typeof r.percentage === "number" && Number.isFinite(r.percentage)) return clamp(r.percentage);
  if (typeof r.percent === "number" && Number.isFinite(r.percent)) return clamp(r.percent);
  const total = Number(r.total ?? r.totalQuestions);
  const correct = Number(r.correct);
  return total > 0 && Number.isFinite(correct) ? clamp((correct / total) * 100) : null;
}

/** Average of results (rounded); null for none. */
export const averageScore = (results, places = 0) => round(mean(results.map(normalize).filter((v) => v !== null)), places);

/** Per-week averages for the last `weeks` weeks ending in the week starting `thisMonday`. results need { day, percent|percentage }. */
export function weeklyTrend(results, thisMonday, addDays, weeks = 4) {
  return Array.from({ length: weeks }, (_, i) => weeks - 1 - i).map((ago) => {
    const start = addDays(thisMonday, -7 * ago);
    const end = addDays(start, 6);
    const rows = results.filter((r) => r.day >= start && r.day <= end);
    return { start, weeks_ago: ago, average: averageScore(rows), results: rows.length };
  });
}

/** Averages of the last n tests, oldest first (one point per test). */
export const lastTests = (results, n = 6) => [...results].sort((a, b) => (a.day < b.day ? -1 : 1)).slice(-n).map((r) => ({ day: r.day, percent: round(normalize(r)) }));
