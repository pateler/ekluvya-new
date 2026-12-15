import { beforeAll, describe, expect, it } from 'vitest';
import * as catalog from '@/api/catalog';
import * as account from '@/api/account';
import * as billing from '@/api/billing';
import { signIn } from './session';

describe('catalogue (seeded IIT JEE Foundation → Class 8 → Maths → Mathematical Tools)', () => {
  beforeAll(() => signIn('student'));

  it('walks track → class → subject → chapter → providers → video', async () => {
    const tracks = await catalog.getTracks();
    const school = tracks.find((t) => t.title === 'School');
    const course = school?.data.find((c) => c.title === 'IIT JEE Foundation');
    expect(course).toBeTruthy();

    const classes = await catalog.getClasses(course!._id);
    expect(classes.map((c) => c.title)).toEqual(['8']);
    const subjects = await catalog.getSubjects(course!._id, classes[0]._id);
    expect(subjects.map((s) => s.title)).toEqual(['Maths']);
    const chapters = await catalog.getChapters(course!._id, classes[0]._id, subjects[0]._id);
    expect(chapters.map((c) => c.title)).toEqual(['Mathematical Tools']);

    const providers = await catalog.getProviders({
      courseId: course!._id,
      classId: classes[0]._id,
      subjectId: subjects[0]._id,
      chapterId: chapters[0]._id,
    });
    expect(providers.map((p) => p.title).sort()).toEqual(['AhaGuru', 'Ekluvya', 'Tutorix']);
    const free = providers[0].data.find((v) => v.is_free_preview)!;
    expect(free).toBeTruthy();

    const details = await catalog.getVideoDetails(free._id);
    expect(details.title).toBe(free.title);
  });

  it('search finds the chapter', async () => {
    const hits = await catalog.search('Mathematical');
    expect(hits.some((h) => h.title.includes('Mathematical Tools'))).toBe(true);
  });
});

describe('account', () => {
  it('me returns the seeded student with the app role', async () => {
    await signIn('student');
    const me = await account.getMe();
    expect(me).toMatchObject({ role: 'student', phone: expect.stringContaining('9000000001') });
  });

  it('plans, billing status and invoices load', async () => {
    await signIn('student');
    expect((await billing.getPlans()).plans.length).toBeGreaterThan(0);
    expect(Array.isArray((await billing.getTransactions()).data)).toBe(true);
  });

  it('logout ends the session', async () => {
    await signIn('student');
    await account.logout();
    await expect(account.getMe()).rejects.toMatchObject({ status: 401 });
  });
});
