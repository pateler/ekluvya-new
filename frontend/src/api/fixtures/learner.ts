/** Learner fixtures (VITE_USE_FIXTURES=true only). Dates are relative to "now" so the screens stay current. */
import type {
  Badge,
  Bookmark,
  ChapterNotePdf,
  ContinueItem,
  Doubt,
  Duel,
  Flashcard,
  GamificationMe,
  LeaderboardRow,
  LiveSession,
  Note,
  QuickCheck,
  ReminderInboxItem,
  ReminderPrefs,
  StudyGroup,
  StudyPlan,
  TeacherComparisonRow,
  TutorMessage,
  WeakTopic,
} from '../types';

const inDays = (d: number, h = 17) => {
  const x = new Date();
  x.setDate(x.getDate() + d);
  x.setHours(h, 0, 0, 0);
  return x.toISOString();
};

export const fxGamification: GamificationMe = {
  stats: {
    xp: 1240,
    current_streak: 6,
    longest_streak: 14,
    daily_goal_minutes: 30,
    today: { minutes: 18, videos_completed: 1, checks_answered: 3, goal_met: false },
    goals_met_total: 21,
  },
  badges: [
    { code: 'streak_3', earned_at: inDays(-20) },
    { code: 'videos_1', earned_at: inDays(-30) },
    { code: 'videos_25', earned_at: inDays(-4) },
    { code: 'goals_5', earned_at: inDays(-9) },
  ],
};

export const fxBadges: Badge[] = [
  { code: 'streak_3', title: '3-day streak', title_hi: '3 दिन की लय', icon: 'flame', rule: 'streak_days', threshold: 3, xp_reward: 15, earned: true },
  { code: 'streak_7', title: '7-day streak', title_hi: '7 दिन की लय', icon: 'flame', rule: 'streak_days', threshold: 7, xp_reward: 40, earned: false },
  { code: 'videos_1', title: 'First lesson', title_hi: 'पहला पाठ', icon: 'play', rule: 'videos_completed', threshold: 1, xp_reward: 10, earned: true },
  { code: 'videos_25', title: '25 lessons', title_hi: '25 पाठ', icon: 'play', rule: 'videos_completed', threshold: 25, xp_reward: 75, earned: true },
  { code: 'goals_5', title: 'Goal getter', title_hi: 'लक्ष्य पूरा', icon: 'target', rule: 'goals_met', threshold: 5, xp_reward: 30, earned: true },
  { code: 'checks_20', title: 'Sharp mind', title_hi: 'तेज़ दिमाग', icon: 'bulb', rule: 'checks_correct', threshold: 20, xp_reward: 40, earned: false },
  { code: 'xp_1000', title: '1,000 XP', title_hi: '1,000 XP', icon: 'star', rule: 'xp', threshold: 1000, xp_reward: 0, earned: true },
];

export const fxContinue: ContinueItem[] = [
  { video_id: 'ek-2', title: 'Questions on Direct and Inverse Proportion - 1', chapter_title: 'Mathematical Tools', subject: 'Maths', provider: 'Ekluvya', position_sec: 314, duration_sec: 506, percent: 62 },
  { video_id: 'ek-3', title: 'Questions on Direct and Inverse Proportion - 2', chapter_title: 'Mathematical Tools', subject: 'Maths', provider: 'Ekluvya', position_sec: 100, duration_sec: 553, percent: 18 },
  { video_id: 'ag-2', title: 'Square and Square Roots of a Number', chapter_title: 'Mathematical Tools', subject: 'Maths', provider: 'AhaGuru', position_sec: 420, duration_sec: 921, percent: 46 },
  { video_id: 'tx-1', title: 'Locating Rational Numbers on Number Line', chapter_title: 'Rational Numbers', subject: 'Maths', provider: 'Tutorix', position_sec: 60, duration_sec: 224, percent: 27 },
];

export const fxWeakTopics: WeakTopic[] = [
  { topic: 'inverse-proportion', label: 'Inverse proportion', subject: 'Maths', attempts: 6, correct: 2, mastery: 0.38, chapter_id: 'ch-1', rewatch: [{ video_id: 'ek-1', title: 'Direct and Inverse Proportion' }] },
  { topic: 'laws-of-exponents', label: 'Laws of exponents', subject: 'Maths', attempts: 4, correct: 2, mastery: 0.5, chapter_id: 'ch-1', rewatch: [{ video_id: 'ag-4', title: 'Laws of Exponents' }] },
  { topic: 'cube-roots', label: 'Cube roots', subject: 'Maths', attempts: 3, correct: 1, mastery: 0.55, chapter_id: 'ch-1', rewatch: [{ video_id: 'ag-3', title: 'Cube and Cube Roots of a Number' }] },
];

export const fxQuickChecks: QuickCheck[] = [
  {
    _id: 'qc-1',
    lessonId: 'ek-1',
    triggerSec: 45,
    prompt: 'If 6 workers finish a job in 10 days, how many days do 12 workers take (same rate)?',
    options: ['20 days', '5 days', '10 days', '12 days'],
    topicTags: ['inverse-proportion'],
  },
  {
    _id: 'qc-2',
    lessonId: 'ek-1',
    triggerSec: 180,
    prompt: 'x and y are in direct proportion. When x = 4, y = 10. What is y when x = 6?',
    options: ['12', '15', '16', '24'],
    topicTags: ['direct-proportion'],
  },
];
export const fxQuickCheckAnswers: Record<string, string> = { 'qc-1': '5 days', 'qc-2': '15' };

export const fxFlashcards: Flashcard[] = [
  { id: 'fc-1', chapter_slug: 'mathematical-tools', front: 'What does BODMAS stand for?', back: 'Brackets, Orders, Division, Multiplication, Addition, Subtraction.', repetitions: 2 },
  { id: 'fc-2', chapter_slug: 'mathematical-tools', front: 'x ∝ 1/y. If x doubles, what happens to y?', back: 'y halves (their product stays constant).', repetitions: 0 },
  { id: 'fc-3', chapter_slug: 'mathematical-tools', front: 'aᵐ × aⁿ = ?', back: 'aᵐ⁺ⁿ', repetitions: 1 },
  { id: 'fc-4', chapter_slug: 'rational-numbers', front: 'Is 0 a rational number?', back: 'Yes: 0 = 0/1.', repetitions: 3 },
];

export const fxNotes: Note[] = [
  { id: 'n-1', video_id: 'ek-1', chapter_id: 'ch-1', timestamp_sec: 72, content: 'Direct proportion: x/y stays constant.', created_at: inDays(-2) },
  { id: 'n-2', video_id: 'ek-1', chapter_id: 'ch-1', timestamp_sec: 241, content: 'Inverse: x × y stays constant — workers vs days example.', created_at: inDays(-2) },
  { id: 'n-3', video_id: 'ag-4', chapter_id: 'ch-1', timestamp_sec: 390, content: '(aᵐ)ⁿ = aᵐⁿ — revise before the test.', created_at: inDays(-5) },
];

export const fxBookmarks: Bookmark[] = [
  { id: 'b-1', kind: 'video', video_id: 'ag-1', chapter_id: 'ch-1', title: 'V-BODMAS', slug: 'ag-1', thumbnail_image: null, created_at: inDays(-1) },
  { id: 'b-2', kind: 'video', video_id: 'tx-2', chapter_id: 'ch-2', title: 'Rational Numbers Between Two Numbers', slug: 'tx-2', thumbnail_image: null, created_at: inDays(-3) },
  { id: 'b-3', kind: 'chapter', video_id: null, chapter_id: 'ch-4', title: 'Polynomials', slug: 'polynomials', thumbnail_image: null, created_at: inDays(-6) },
];

export const fxDoubts: Doubt[] = [
  {
    id: 'd-1',
    chapter_id: 'ch-1',
    video_id: 'ek-1',
    title: 'Why is speed vs time an inverse proportion?',
    body: 'For a fixed distance, if I go faster I take less time — but how do I check it is exactly inverse?',
    timestamp_sec: 241,
    author_name: 'Aarav',
    is_mine: false,
    moderation_status: 'approved',
    upvote_count: 12,
    upvoted: true,
    created_at: inDays(-1),
    answers: [{ id: 'a-1', body: 'Check that speed × time is the same for every pair: that product is the distance.', author_name: 'Prof. Sudha Sridhar', is_teacher_verified: true }],
  },
  {
    id: 'd-2',
    chapter_id: 'ch-1',
    video_id: null,
    title: 'Is 1/0 a rational number?',
    body: 'The definition says p/q, so is q = 0 allowed?',
    author_name: 'You',
    is_mine: true,
    moderation_status: 'pending',
    upvote_count: 0,
    upvoted: false,
    created_at: inDays(0, 9),
    answers: [],
  },
];

export const fxReminderPrefs: ReminderPrefs = {
  enabled: true,
  channels: { in_app: true, whatsapp: false, email: true },
  preferred_time: '18:00',
  quiet_hours: { start: '21:30', end: '07:00' },
  timezone: 'Asia/Kolkata',
  consent_at: inDays(-40),
};

export const fxInbox: ReminderInboxItem[] = [
  { id: 'r-1', title: 'Keep your 6-day streak going', body: '12 more minutes to hit today’s goal.', created_at: inDays(0, 16) },
  { id: 'r-2', title: 'Live class tomorrow', body: 'Linear Equations doubt-clearing at 5 PM.', created_at: inDays(-1), read: true },
];

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const fxPlan: StudyPlan = {
  exam_name: 'Class 8 Half-yearly',
  exam_date: inDays(24),
  hours_per_day: 1.5,
  days_left: 24,
  weekly_schedule: [
    'Mathematical Tools',
    'Rational Numbers',
    'Linear Equations',
    'Polynomials',
    'Coordinate Geometry',
    'Weekly revision & weak-topic quick checks',
    'Rest & flashcards',
  ].map((title, index) => ({
    index,
    day: DAYS[index],
    chapter_slug: title.toLowerCase().replace(/\s+/g, '-'),
    task_title: index < 5 ? `Watch & practise: ${title}` : title,
    minutes: index === 6 ? 20 : 90,
    completed: index < 2,
  })),
};

export const fxLive: LiveSession[] = [
  { id: 'l-1', title: 'Linear Equations: doubt clearing', description: 'Bring your toughest word problems.', chapter_slug: 'linear-equations', faculty_name: 'Prof. Sudha Sridhar', scheduled_at: inDays(1), duration_min: 45, capacity: 200, is_cancelled: false, registered: true, join_url: '#' },
  { id: 'l-2', title: 'Mathematical Tools: speed revision', description: 'BODMAS, exponents and proportion in 40 minutes.', chapter_slug: 'mathematical-tools', faculty_name: 'Ekluvya Faculty', scheduled_at: inDays(3, 18), duration_min: 40, capacity: 300, is_cancelled: false, registered: false },
  { id: 'l-3', title: 'NEET Foundation: cell structure', description: 'Biology live with practice MCQs.', chapter_slug: null, faculty_name: 'Dr. Meera Rao', scheduled_at: inDays(5, 16), duration_min: 60, capacity: null, is_cancelled: false, registered: false },
];

export const fxGroups: StudyGroup[] = [
  { id: 'g-1', name: 'Class 8 Maths Squad', invite_code: 'MATH8X', member_count: 6, is_owner: true },
  { id: 'g-2', name: 'Foundation Night Owls', invite_code: 'OWL42', member_count: 11 },
];
export const fxDuels: Duel[] = [
  { id: 'du-1', opponent_name: 'Aarav', chapter_slug: 'mathematical-tools', status: 'completed', my_score: 8, opponent_score: 6 },
  { id: 'du-2', opponent_name: 'Diya', chapter_slug: 'rational-numbers', status: 'pending' },
];
export const fxLeaderboard: LeaderboardRow[] = [
  { rank: 1, name: 'Diya', xp: 2140 },
  { rank: 2, name: 'Aarav', xp: 1810 },
  { rank: 3, name: 'You', xp: 1240, is_me: true },
  { rank: 4, name: 'Kabir', xp: 990 },
  { rank: 5, name: 'Ishaan', xp: 870 },
];

export const fxTutorHistory: TutorMessage[] = [
  { role: 'user', content: 'Explain inverse proportion with an example.' },
  {
    role: 'assistant',
    content:
      'Two quantities are in inverse proportion when their product stays the same. Example: 6 workers take 10 days, so 12 workers take 5 days, because 6 × 10 = 12 × 5 = 60 worker-days.',
    citations: [{ video_id: 'ek-1', title: 'Direct and Inverse Proportion', timestamp_sec: 241 }],
  },
];

export const fxTeacherComparison: TeacherComparisonRow[] = [
  { teacher_id: 'ahaguru', name: 'Prof. Sudha Sridhar', provider: 'AhaGuru', rating_avg: 5, rating_count: 2, bayesian_score: 4.61, recommended: true },
  { teacher_id: 'tutorix', name: 'Tutorix Faculty', provider: 'Tutorix', rating_avg: 4.8, rating_count: 6, bayesian_score: 4.6, recommended: false },
  { teacher_id: 'ekluvya', name: 'Ekluvya Faculty', provider: 'Ekluvya', rating_avg: 5, rating_count: 1, bayesian_score: 4.57, recommended: false },
];

export const fxChapterNotes: ChapterNotePdf[] = [
  { id: 'pdf-1', title: 'Mathematical Tools: summary notes', pages: 12, size_kb: 840 },
  { id: 'pdf-2', title: 'Mathematical Tools: practice sheet', pages: 6, size_kb: 410 },
];

/** Old /api/exam/questions/:class shape. */
export const fxExamQuestions = [
  { id: 'eq-1', question: 'If 3x = 81, what is x?', options: ['3', '4', '9', '27'], correctIndex: 1, explanation: '3⁴ = 81, so x = 4.' },
  { id: 'eq-2', question: 'Cube root of 1728 is', options: ['11', '12', '13', '14'], correctIndex: 1, explanation: '12 × 12 × 12 = 1728.' },
  { id: 'eq-3', question: '15% of 240 is', options: ['24', '30', '36', '40'], correctIndex: 2, explanation: '0.15 × 240 = 36.' },
  { id: 'eq-4', question: 'If 6 workers finish a job in 10 days, 12 workers take', options: ['5 days', '10 days', '15 days', '20 days'], correctIndex: 0, explanation: 'Inverse proportion: 6 × 10 = 12 × d, so d = 5.' },
  { id: 'eq-5', question: '(2³)² equals', options: ['32', '64', '12', '36'], correctIndex: 1, explanation: '(aᵐ)ⁿ = aᵐⁿ, so 2⁶ = 64.' },
];
