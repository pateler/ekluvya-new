/** Pure helpers for the teacher dashboard: table filters and sorting, CSV export, dates. */
import type { Status, StudentRow } from '@/api/teacher';
import { duration, formatDay } from './chart';

export type Lang = 'en' | 'hi';
export const STATUS_LABEL: Record<Status, [string, string]> = {
  excelling: ['Excelling', 'उत्कृष्ट'],
  on_track: ['On track', 'सही राह पर'],
  attention: ['Needs attention', 'ध्यान चाहिए'],
};

export type SortKey = 'name' | 'average' | 'syllabus' | 'streak' | 'last' | 'week' | 'status';
export interface Sort {
  key: SortKey;
  dir: 1 | -1;
}
export const DEFAULT_SORT: Sort = { key: 'average', dir: -1 };
const KEYS: SortKey[] = ['name', 'average', 'syllabus', 'streak', 'last', 'week', 'status'];

export const parseSort = (value: string | null): Sort => {
  const [key, dir] = (value ?? '').split('.');
  return KEYS.includes(key as SortKey) ? { key: key as SortKey, dir: dir === 'asc' ? 1 : -1 } : DEFAULT_SORT;
};
export const sortParam = (s: Sort) => `${s.key}.${s.dir === 1 ? 'asc' : 'desc'}`;

/** The average shown: overall, or of one subject when the subject filter is set. */
export const averageFor = (row: StudentRow, subject: string) => (subject ? (row.subjects.find((s) => s.name === subject)?.average ?? null) : row.average);

export interface Filters {
  search: string;
  status: string;
  subject: string;
  /** Stat-card filter: only students active today. */
  activeToday?: boolean;
  today?: string;
}

export const filterStudents = (rows: StudentRow[], f: Filters) => {
  const term = f.search.trim().toLowerCase();
  return rows.filter(
    (r) =>
      (!term || r.name.toLowerCase().includes(term)) &&
      (!f.status || r.status === f.status) &&
      (!f.subject || averageFor(r, f.subject) !== null) &&
      (!f.activeToday || r.last_active_day === f.today),
  );
};

const STATUS_RANK: Record<Status, number> = { attention: 0, on_track: 1, excelling: 2 };
const sortValue = (r: StudentRow, key: SortKey, subject: string): string | number | null =>
  key === 'name'
    ? r.name.toLowerCase()
    : key === 'average'
      ? averageFor(r, subject)
      : key === 'syllabus'
        ? r.syllabus
        : key === 'streak'
          ? r.streak
          : key === 'week'
            ? r.week_minutes
            : key === 'status'
              ? STATUS_RANK[r.status]
              : r.days_away === null
                ? null
                : -r.days_away; // "last active": descending = most recent first

/** Missing values always go last, whichever the direction. */
export const sortStudents = (rows: StudentRow[], sort: Sort, subject = '') =>
  [...rows].sort((a, b) => {
    const x = sortValue(a, sort.key, subject);
    const y = sortValue(b, sort.key, subject);
    if (x === y) return a.name.localeCompare(b.name);
    if (x === null) return 1;
    if (y === null) return -1;
    return (x > y ? 1 : -1) * sort.dir;
  });

export function lastActive(row: Pick<StudentRow, 'days_away' | 'last_active_day'>, lang: Lang): string {
  const { days_away: days, last_active_day: day } = row;
  const hi = lang === 'hi';
  if (days === null || !day) return hi ? 'अभी तक नहीं' : 'Not yet';
  if (days <= 0) return hi ? 'आज' : 'Today';
  if (days === 1) return hi ? 'कल' : 'Yesterday';
  if (days <= 30) return hi ? `${days} दिन पहले` : `${days} days ago`;
  return formatDay(day, lang);
}

const cell = (value: unknown) => {
  let s = value === null || value === undefined ? '' : String(value);
  // Neutralise spreadsheet formulas.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Only the columns the table shows. Starts with a UTF-8 BOM so spreadsheets read Hindi correctly. */
export function studentsCsv(rows: StudentRow[], subject: string, lang: Lang): string {
  const hi = lang === 'hi';
  const head = [
    hi ? 'नाम' : 'Name',
    hi ? 'कक्षा' : 'Class',
    subject ? `${hi ? 'औसत' : 'Average'} (${subject}) %` : `${hi ? 'औसत' : 'Average'} %`,
    hi ? 'पाठ्यक्रम प्रगति %' : 'Syllabus progress %',
    hi ? 'सिलसिला (दिन)' : 'Streak (days)',
    hi ? 'आख़िरी बार सक्रिय' : 'Last active',
    hi ? 'इस सप्ताह' : 'This week',
    hi ? 'स्थिति' : 'Status',
  ];
  const lines = rows.map((r) => [
    r.name,
    r.class,
    averageFor(r, subject),
    r.syllabus,
    r.streak,
    lastActive(r, lang),
    duration(r.week_minutes, lang),
    STATUS_LABEL[r.status][hi ? 1 : 0],
  ]);
  return `\uFEFF${[head, ...lines].map((line) => line.map(cell).join(',')).join('\r\n')}`;
}

export const csvFilename = (klass: string, section: string, day: string) =>
  `class-${`${klass}-${section}`.replace(/[^\w-]+/g, '-').replace(/-+$/, '')}-${day}.csv`;

/** A datetime-local value read as India time, as the ISO string the API expects. */
export const istToIso = (local: string) => `${local.length === 16 ? `${local}:00` : local}+05:30`;
/** The reverse, for editing. */
export const isoToIst = (iso: string) => new Date(Date.parse(iso) + 5.5 * 3600_000).toISOString().slice(0, 16);
export const istDateTime = (iso: string, lang: Lang) =>
  `${new Date(iso).toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' })} IST`;

/** Splits plain text into text and https links (nothing else is interpreted). */
export const linkParts = (text: string) => text.split(/(https:\/\/[^\s<>"']+)/g).filter(Boolean);
