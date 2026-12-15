/** Pure helpers for the parent charts: axis ticks, heat levels, durations and delta text. */

/** Evenly spaced ticks from 0 to a round number at or above `max` (about `count` steps). */
export function niceTicks(max: number, count = 4): number[] {
  if (!(max > 0)) return [0, 10, 20, 30, 40];
  const raw = max / count;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(1, [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw) ?? 10 * pow);
  const top = Math.ceil(max / step) * step;
  return Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
}

/** Percentages always use the same steady axis. */
export const SCORE_TICKS = [0, 25, 50, 75, 100];

/** 0 none, 1 under 20 min, 2 under 40 min, 3 40 min or more. */
export const heatLevel = (minutes: number): 0 | 1 | 2 | 3 => (minutes <= 0 ? 0 : minutes < 20 ? 1 : minutes < 40 ? 2 : 3);

export function duration(minutes: number, lang: 'en' | 'hi'): string {
  const total = Math.max(0, Math.round(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  const [hours, mins] = lang === 'hi' ? ['घंटे', 'मिनट'] : ['h', 'min'];
  if (!h) return `${m} ${mins}`;
  return m ? `${h} ${hours} ${m} ${mins}` : `${h} ${hours}`;
}

export const locale = (lang: 'en' | 'hi') => (lang === 'hi' ? 'hi-IN' : 'en-IN');

/** Formats a YYYY-MM-DD day without shifting it into the viewer's time zone. */
export const formatDay = (day: string, lang: 'en' | 'hi', options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString(locale(lang), { ...options, timeZone: 'UTC' });

/** Monday = 0 … Sunday = 6. */
export const weekday = (day: string) => (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;

export const signed = (value: number) => `${value > 0 ? '+' : value < 0 ? '−' : '±'}${Math.abs(value)}`;

export const hourRange = (from: number, to: number, lang: 'en' | 'hi') => {
  const hour = (h: number) => new Date(Date.UTC(2000, 0, 1, h % 24)).toLocaleTimeString(locale(lang), { hour: 'numeric', timeZone: 'UTC' });
  return `${hour(from)} – ${hour(to)}`;
};
