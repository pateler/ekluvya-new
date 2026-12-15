/** Cross-role flows that exercise the remaining client calls in the order a real week would produce them. */
import { describe, expect, it } from 'vitest';
import * as L from '@/api/learner';
import * as R from '@/api/roles';
import * as A from '@/api/account';
import * as B from '@/api/billing';
import { signIn, signInPhone } from './session';

const oid = (hex: string) => hex.padStart(24, '0');
const CHAPTER = oid('ca0401');
const EPISODE = oid('ca0800');

describe('teacher prepares → student learns → teacher answers → admin moderates', () => {
  const ids: { quickCheck?: string; live?: string; note?: string; doubt?: string; answer?: string; group?: string } = {};

  it('teacher: quick check, live class, notes PDF', async () => {
    await signIn('teacher');
    await R.createQuickCheck({
      video_id: EPISODE,
      trigger_type: 'end_of_video',
      trigger_sec: 0,
      prompt: 'SI unit of mass?',
      options: ['kilogram', 'pound', 'gram', 'tonne'],
      correct_answer: 'kilogram',
      explanation: 'The kilogram is the SI base unit of mass.',
    });
    const live = await R.scheduleLive({
      title: 'Measurement doubts',
      scheduled_at: new Date(Date.now() + 2 * 864e5).toISOString(),
      duration_min: 45,
      join_url: 'https://meet.example.com/measure',
      faculty_name: 'Ravi Teacher',
    });
    ids.live = live.id;
    const form = new FormData();
    form.set('chapter_id', CHAPTER);
    form.set('title', 'Measurement summary');
    form.set('content_type', 'episode');
        form.set('file', new Blob(['%PDF-1.4\n', ' '.repeat(2048), '\n%%EOF'], { type: 'application/pdf' }), 'summary.pdf');
    ids.note = (await R.uploadChapterNote(form)).id;
  });

  it('student: quick check attempt, live registration, notes download, rating, doubt', async () => {
    await signIn('student');
    const qc = (await L.getQuickChecks(EPISODE)).find((q) => q.prompt === 'SI unit of mass?')!;
    expect(qc).toBeTruthy();
    const result = await L.submitQuickCheck(qc._id, 'kilogram');
    expect(result.correct).toBe(true);

    await L.registerLive(ids.live!);
    expect((await L.myLive()).items.some((l) => l.id === ids.live)).toBe(true);
    await L.unregisterLive(ids.live!);

    // Teacher uploads are never free (is_free is admin-only): the student subscribes first (mock checkout).
    const [plan] = (await B.getPlans()).plans;
    const order = await B.createOrder(plan._id);
    await B.verifyPayment(await B.mockCheckout(order.orderId));
    const dl = await L.chapterNoteDownload(ids.note!);
    expect(dl.url).toBeTruthy();

    const profile = (await A.getActiveProfile())!;
    await L.submitRating({ mediaId: EPISODE, profileId: profile._id, ratingPoints: 5, feedBack: 'Clear' });
    expect((await L.getMyRating(EPISODE, profile._id)).rating_points).toBe(5);

    ids.doubt = (await L.askDoubt({ chapter_id: CHAPTER, title: 'Mass vs weight?', body: 'Is mass the same thing as weight?' })).id;
    ids.group = (await L.createGroup('Measurement crew')).id;
  });

  it('second student joins the group and challenges the first', async () => {
    await signIn('student');
    const group = (await L.listGroups()).items.find((g) => g.id === ids.group)!;
    await signInPhone('9000000066'); // throwaway classmate
    await L.joinGroup(group.invite_code);
    const duel = await L.createDuel({ opponent_id: oid('de0001'), group_id: group.id, chapter_slug: 'mathematical-tools', score: 80 });
    expect(duel.id).toBeTruthy();
  });

  it('teacher answers and verifies; admin moderates', async () => {
    await signIn('teacher');
    const answered = await L.answerDoubt(ids.doubt!, 'Mass is matter; weight is the force of gravity on it.');
    const answer = answered.answers.at(-1)!;
    await L.verifyAnswer(ids.doubt!, answer.id);
    expect((await R.getTeacherDoubts()).items.some((d) => d.id === ids.doubt)).toBe(false); // verified → not open

    await signIn('admin');
    await L.moderateDoubt(ids.doubt!, 'approved');
    const classmate = (await R.listUsers()).find((u) => String(u.phone ?? '').endsWith('066')); // phones are masked
    expect(classmate).toBeTruthy();
    await R.updateUserRole(classmate!.id, 'teacher');
    expect((await R.listUsers()).find((u) => u.id === classmate!.id)?.role).toBe('teacher');
  });

  it('student exam result', async () => {
    await signIn('student');
    await expect(
      L.saveExamResult({ examClass: '8', totalQuestions: 5, attempted: 5, unattempted: 0, correct: 4, wrong: 1, percentage: 80, score: 4 }),
    ).resolves.toBeDefined();
  });
});
