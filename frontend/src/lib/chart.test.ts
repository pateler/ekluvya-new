import { describe, expect, it } from 'vitest';
import { duration, formatDay, heatLevel, niceTicks, signed, weekday } from './chart';

describe('chart helpers', () => {
  it('makes even ticks that cover the data', () => {
    expect(niceTicks(70)).toEqual([0, 20, 40, 60, 80]);
    expect(niceTicks(265)).toEqual([0, 100, 200, 300]);
    expect(niceTicks(3)).toEqual([0, 1, 2, 3]);
  });
  it('has a usable axis with no data', () => {
    expect(niceTicks(0)).toEqual([0, 10, 20, 30, 40]);
  });
  it('maps minutes to four heat levels', () => {
    expect([0, 5, 20, 40, 300].map(heatLevel)).toEqual([0, 1, 2, 3, 3]);
  });
  it('writes durations in both languages', () => {
    expect(duration(225, 'en')).toBe('3 h 45 min');
    expect(duration(60, 'en')).toBe('1 h');
    expect(duration(25, 'hi')).toBe('25 मिनट');
  });
  it('keeps a calendar day on its date and weekday', () => {
    expect(formatDay('2026-11-12', 'en')).toBe('12 Nov');
    expect(weekday('2026-11-09')).toBe(0);
    expect(weekday('2026-11-15')).toBe(6);
  });
  it('signs deltas', () => {
    expect([5, -3, 0].map(signed)).toEqual(['+5', '−3', '±0']);
  });
});
