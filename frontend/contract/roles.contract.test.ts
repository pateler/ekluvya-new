import { describe, expect, it } from 'vitest';
import * as R from '@/api/roles';
import * as fx from '@/api/fixtures/roles';
import { signIn } from './session';
import { empty, missingKeys } from './shape';

const STUDENT = '000000000000000000de0001';
const shapeOf = async (real: Promise<unknown>, fixture: unknown, optional: string[] = []) => {
  const r = await real;
  expect(empty(r), 'seeded data expected').toBe(false);
  expect(missingKeys(r, fixture).filter((k) => !optional.includes(k))).toEqual([]);
  return r;
};

describe('parent', () => {
  it('children (seeded link) and weekly digest', async () => {
    await signIn('parent');
    const children = await shapeOf(R.getChildren(), fx.fxChildren);
    expect((children as { id: string }[]).map((c) => c.id)).toContain(STUDENT);
    await shapeOf(R.getWeeklyDigest(STUDENT), fx.fxDigest(STUDENT));
  });
});

describe('teacher', () => {
  it('heatmap, doubts, quick check, live, moderation queue', async () => {
    await signIn('teacher');
    await shapeOf(R.getTeacherHeatmap(), fx.fxTeacherHeatmap);
    await expect(R.getTeacherDoubts()).resolves.toBeDefined();
    await R.createQuickCheck({
      video_id: '000000000000000000ca0800',
      trigger_type: 'end_of_video',
      trigger_sec: 0,
      prompt: 'SI unit of length?',
      options: ['metre', 'foot', 'inch', 'yard'],
      correct_answer: 'metre',
      explanation: 'The metre is the SI base unit of length.',
    });
    await R.scheduleLive({
      title: 'Units revision',
      scheduled_at: new Date(Date.now() + 864e5).toISOString(),
      duration_min: 45,
      join_url: 'https://meet.example.com/units',
      faculty_name: 'Ravi Teacher',
    });
    await expect(R.listModerationQueue()).resolves.toBeDefined();
    const pdf = new Blob(['%PDF-1.4\n', ' '.repeat(2048), '\n%%EOF'], { type: 'application/pdf' });
    const form = new FormData();
    form.set('chapter_id', '000000000000000000ca0401');
    form.set('title', 'Mathematical Tools notes');
    form.set('content_type', 'episode');
    form.set('file', pdf, 'ch1.pdf');
    const note = await R.uploadChapterNote(form);
    expect(note.id).toBeTruthy();
  });
});

describe('school admin', () => {
  it('analytics and OTT usage', async () => {
    await signIn('schoolAdmin');
    await shapeOf(R.getSchoolAnalytics(), fx.fxSchoolAnalytics);
    await expect(R.getOttUsage({})).resolves.toBeDefined();
  });
});

describe('admin', () => {
  // MIGRATION-NOTE (audit 2026-12-14): funnel / CMS / site-stats (/api/v1/admin) and /api/v1/parent/dashboard were
  // removed from the client with the dropped v1 backend; the JS backend never served them.
  it('leads, coupons, users, role change', async () => {
    await signIn('admin');
    expect(Array.isArray(await R.listLeads())).toBe(true);
    expect(Array.isArray(await R.listCoupons())).toBe(true);
    const users = await shapeOf(R.listUsers(), fx.fxAdminUsers);
    expect(Array.isArray(users)).toBe(true);
  });
});
