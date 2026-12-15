import { describe, expect, it } from 'vitest';
import { resolveLegacyRedirect } from './constants.js';

describe('resolveLegacyRedirect', () => {
  it('maps exact and pattern paths', () => {
    expect(resolveLegacyRedirect('/home/courses')).toBeUndefined(); // old-site URL is served, not redirected
    expect(resolveLegacyRedirect('/app/courses')).toBe('/home/courses');
    expect(resolveLegacyRedirect('/watch/3/abc123')).toBe('/app/watch/v/abc123');
    expect(resolveLegacyRedirect('/report/42/')).toBeUndefined(); // served at its old URL
    expect(resolveLegacyRedirect('/test')).toBe('/setup');
    expect(resolveLegacyRedirect('/app/exam')).toBe('/exam');
    expect(resolveLegacyRedirect('/exam')).toBeUndefined(); // served at its old URL
  });
  it('ignores unknown paths and encodes params', () => {
    expect(resolveLegacyRedirect('/courses')).toBe('/home/courses'); // new-site duplicate → old URL
    expect(resolveLegacyRedirect('/signup')).toBe('/login');
    expect(resolveLegacyRedirect('/nope')).toBeUndefined();
    expect(resolveLegacyRedirect('/home/courses/jee')).toBeUndefined();
    expect(resolveLegacyRedirect('/watch/3')).toBeUndefined();
    expect(resolveLegacyRedirect('/topic/a%2F..%2Fadmin')).toBe('/app/topic/a%2F..%2Fadmin');
  });
});
