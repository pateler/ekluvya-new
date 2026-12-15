// Week-over-week change. Inputs are numbers or null (no data). Output null when there is nothing to compare.
export const delta = (current, previous, places = 0) => {
  if (current === null || current === undefined || previous === null || previous === undefined) return null;
  return Number((current - previous).toFixed(places));
};
/** Counts/minutes: both zero means "no activity either week" -> null, so the UI shows no arrow. */
export const countDelta = (current, previous) => (!current && !previous ? null : current - previous);
