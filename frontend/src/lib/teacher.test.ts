import { describe, expect, it } from 'vitest';
import type { StudentRow } from '@/api/teacher';
import { niceTicks } from './chart';
import { csvFilename, filterStudents, isoToIst, istToIso, lastActive, linkParts, parseSort, sortParam, sortStudents, studentsCsv } from './teacher';

const row = (name: string, average: number | null, extra: Partial<StudentRow> = {}): StudentRow => ({
  id: name,
  name,
  class: '8',
  section: 'A',
  average,
  subjects: average === null ? [] : [{ name: 'Maths', average: 100 - average }],
  syllabus: 50,
  streak: 1,
  last_active_day: '2026-12-11',
  days_away: 0,
  week_minutes: 230,
  focus: null,
  status: 'on_track',
  ...extra,
});
const rows = [row('Meera P', 91, { status: 'excelling' }), row('Ishaan T', 47, { status: 'attention', days_away: 9 }), row('New K', null, { days_away: null, last_active_day: null })];

describe('teacher table', () => {
  it('filters by name, status, subject and today', () => {
    const base = { search: '', status: '', subject: '' };
    expect(filterStudents(rows, { ...base, search: 'ish' }).map((r) => r.name)).toEqual(['Ishaan T']);
    expect(filterStudents(rows, { ...base, status: 'excelling' }).map((r) => r.name)).toEqual(['Meera P']);
    expect(filterStudents(rows, { ...base, subject: 'Maths' })).toHaveLength(2);
    expect(filterStudents(rows, { ...base, activeToday: true, today: '2026-12-11' })).toHaveLength(2);
  });

  it('sorts with missing values last in both directions and by subject', () => {
    expect(sortStudents(rows, { key: 'average', dir: -1 }).map((r) => r.name)).toEqual(['Meera P', 'Ishaan T', 'New K']);
    expect(sortStudents(rows, { key: 'average', dir: 1 }).map((r) => r.name)).toEqual(['Ishaan T', 'Meera P', 'New K']);
    expect(sortStudents(rows, { key: 'average', dir: -1 }, 'Maths')[0].name).toBe('Ishaan T');
    expect(sortStudents(rows, { key: 'last', dir: -1 })[0].name).toBe('Meera P');
    expect(parseSort('name.asc')).toEqual({ key: 'name', dir: 1 });
    expect(parseSort('evil')).toEqual({ key: 'average', dir: -1 });
    expect(sortParam(parseSort('week.desc'))).toBe('week.desc');
  });

  it('builds a CSV with a BOM, shown columns only, escaping and formula guarding', () => {
    const csv = studentsCsv([row('=cmd, "x"', 70)], '', 'en');
    expect(csv.startsWith('\uFEFFName,Class,Average %')).toBe(true);
    expect(csv.split('\r\n')[1]).toBe('"\'=cmd, ""x""",8,70,50,1,Today,3 h 50 min,On track');
    expect(csvFilename('8', 'A', '2026-12-11')).toBe('class-8-A-2026-12-11.csv');
  });

  it('words dates, converts India time, finds https links and scales charts', () => {
    expect(lastActive({ days_away: 1, last_active_day: '2026-12-10' }, 'en')).toBe('Yesterday');
    expect(lastActive({ days_away: 6, last_active_day: '2026-12-05' }, 'en')).toBe('6 days ago');
    expect(istToIso('2026-12-12T18:30')).toBe('2026-12-12T18:30:00+05:30');
    expect(isoToIst('2026-12-12T13:00:00.000Z')).toBe('2026-12-12T18:30');
    expect(linkParts('see https://ex.am/a now javascript:alert(1)')).toEqual(['see ', 'https://ex.am/a', ' now javascript:alert(1)']);
    expect(niceTicks(48)).toEqual([0, 20, 40, 60]);
  });
});
