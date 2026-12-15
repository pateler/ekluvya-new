// The most common two-hour IST window. Needs at least `minSessions` (default 3) data points, else null.
/** hours: 24 counts (sessions or minutes per IST hour). Returns { from_hour, to_hour, share } (share = % of data in the window). */
export function usualStudyTime(hours, minSessions = 3) {
  if (!Array.isArray(hours) || hours.length !== 24) return null;
  const total = hours.reduce((a, b) => a + b, 0);
  if (total < minSessions) return null;
  let from = 0;
  let best = -1;
  for (let h = 0; h < 23; h += 1) {
    const sum = hours[h] + hours[h + 1];
    if (sum > best) { best = sum; from = h; }
  }
  return { from_hour: from, to_hour: from + 2, share: Math.round((best / total) * 100) };
}

/** Builds the histogram from Date objects (IST hour of each). */
export function hourHistogram(dates) {
  const hours = Array(24).fill(0);
  for (const d of dates) hours[new Date(new Date(d).getTime() + 330 * 60000).getUTCHours()] += 1;
  return hours;
}
