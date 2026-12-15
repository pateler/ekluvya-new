import { beforeAll, describe, expect, it } from 'vitest';
import * as L from '@/api/learner';
import { signIn } from './session';
import * as fx from '@/api/fixtures/learner';
import { empty, missingKeys } from './shape';

// Seeded ids (backend/scripts/seedDev.js DEMO).
const oid = (hex: string) => hex.padStart(24, '0');
const CHAPTER = oid('ca0401');
const COURSE = oid('ca0101');
const FREE_EPISODE = oid('ca0800');

describe('learner API (student)', () => {
  beforeAll(() => signIn('student'));

  // Reads: each must answer 2xx with the shape the client maps.
  it.each([
    ['getContinue', () => L.getContinue()],
    ['getChapterProgress', () => L.getChapterProgress(CHAPTER)],
    ['getGamification', () => L.getGamification()],
    ['getBadges', () => L.getBadges()],
    ['getReminderPrefs', () => L.getReminderPrefs()],
    ['getInbox', () => L.getInbox()],
    ['getQuickChecks', () => L.getQuickChecks(FREE_EPISODE)],
    ['getFlashcardsToday', () => L.getFlashcardsToday()],
    ['listNotes', () => L.listNotes({ video_id: FREE_EPISODE })],
    ['listBookmarks', () => L.listBookmarks()],
    ['listDoubts', () => L.listDoubts({ chapter_id: CHAPTER })],
    ['listGroups', () => L.listGroups()],
    ['listDuels', () => L.listDuels()],
    ['getLeaderboard', () => L.getLeaderboard()],
    ['compareTeachers', () => L.compareTeachers(COURSE)],
    ['getWeakTopics', () => L.getWeakTopics()],
    ['getTutorHistory', () => L.getTutorHistory()],
    ['getPlan', () => L.getPlan()],
    ['listChapterNotes', () => L.listChapterNotes(CHAPTER)],
    ['listLive', () => L.listLive()],
    ['myLive', () => L.myLive()],
  ] as const)('%s', async (_name, call) => {
    await expect(call()).resolves.toBeDefined();
  });

  // Writes, in an order where later steps use earlier results.
  it('progress, goal, reminders', async () => {
    await L.saveProgress(FREE_EPISODE, 120, 581);
    const cont = await L.getContinue();
    expect(cont.items.some((c) => c.video_id === FREE_EPISODE)).toBe(true);
    await L.setDailyGoal(30);
    await L.updateReminderPrefs({ enabled: false });
  });

  it('notes create → update → delete', async () => {
    const note = await L.createNote({ video_id: FREE_EPISODE, timestamp_sec: 42, content: 'Units first' });
    await L.updateNote(note.id, 'Units first, then graphs');
    await L.deleteNote(note.id);
  });

  it('bookmark toggle', async () => {
    await L.toggleBookmark('video', FREE_EPISODE);
    expect((await L.listBookmarks('video')).items.some((b) => b.video_id === FREE_EPISODE)).toBe(true);
  });

  it('doubt ask → upvote', async () => {
    const d = await L.askDoubt({ chapter_id: CHAPTER, video_id: FREE_EPISODE, title: 'Why SI units?', body: 'Why do we use SI units everywhere?' });
    await L.upvoteDoubt(d.id);
  });

  it('groups create → leave, leaderboard opt-in, planner, tutor', async () => {
    const g = await L.createGroup('Class 8 Maths');
    await L.leaveGroup(g.id);
    await L.setLeaderboardOptIn(true);
    const plan = await L.generatePlan({ exam_name: 'JEE Foundation', exam_date: '2027-03-01', hours_per_day: 2 });
    expect(plan).toBeTruthy();
    await L.toggleTask(0, true);
    const reply = await L.askTutor({ message: 'What is a unit?', chapter_id: CHAPTER });
    expect(reply.reply.content.length).toBeGreaterThan(0);
    const history = await L.getTutorHistory();
    expect(history.items.map((m) => m.role)).toEqual(['user', 'assistant']);
  });
});

describe('learner read shapes match what the screens use (fixtures)', () => {
  beforeAll(() => signIn('student'));
  const P = (items: unknown[]) => ({ total: items.length, items });
  // Optional in the client types (the screens render without them).
  const OPTIONAL: Record<string, string[]> = {
    getContinue: ['subject', 'provider', 'thumbnail_url'],
    listDoubts: ['timestamp_sec'],
    listLive: ['join_url'], // revealed only inside the join window
  };

  it.each([
    ['getGamification', () => L.getGamification(), fx.fxGamification],
    ['getBadges', () => L.getBadges(), fx.fxBadges],
    ['getContinue', () => L.getContinue(), P(fx.fxContinue)],
    ['getReminderPrefs', () => L.getReminderPrefs(), fx.fxReminderPrefs],
    ['getInbox', () => L.getInbox(), fx.fxInbox],
    ['listNotes', () => L.listNotes({}), P(fx.fxNotes)],
    ['listBookmarks', () => L.listBookmarks(), P(fx.fxBookmarks)],
    ['listDoubts', () => L.listDoubts({ chapter_id: CHAPTER }), P(fx.fxDoubts)],
    ['listGroups', () => L.listGroups(), fx.fxGroups],
    ['getLeaderboard', () => L.getLeaderboard(), fx.fxLeaderboard],
    ['getWeakTopics', () => L.getWeakTopics(), fx.fxWeakTopics],
    ['getPlan', () => L.getPlan(), fx.fxPlan],
    ['listLive', () => L.listLive(), fx.fxLive],
    ['getTutorHistory', () => L.getTutorHistory(), P(fx.fxTutorHistory)],
  ] as const)('%s', async (name, call, fixture) => {
    const real = await call();
    if (empty(real)) return; // nothing seeded to compare
    expect(missingKeys(real, fixture).filter((k) => !OPTIONAL[name]?.includes(k))).toEqual([]);
  });
});
