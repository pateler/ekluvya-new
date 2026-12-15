/**
 * Fixtures (used ONLY when VITE_USE_FIXTURES=true). Content mirrors docs/design/ekluvya-providers-*.jpg:
 * IIT JEE Foundation · Class 8 · Maths · Chapter 1 Mathematical Tools · providers Ekluvya / AhaGuru / Tutorix.
 */
import type { CatalogChapter, CatalogClass, CatalogSubject, ProviderChannel, SearchHit, TrackGroup } from '../types';

const course = (id: string, title: string, order: number) => ({ _id: id, title, slug: id, order });

export const fxTracks: TrackGroup[] = [
  {
    _id: 'school',
    title: 'School',
    order: 1,
    data: [
      course('iit-jee-foundation', 'IIT JEE Foundation', 1),
      course('neet-foundation', 'NEET Foundation', 2),
      course('cbse', 'CBSE', 3),
      course('icse', 'ICSE', 4),
      course('revision', 'Revision', 5),
      course('primary', 'Primary', 6),
      course('pre-primary', 'Pre-Primary', 7),
    ],
  },
  { _id: 'college', title: 'College', order: 2, data: [course('engineering-maths', 'Engineering Maths', 1), course('bcom', 'B.Com Essentials', 2)] },
  { _id: 'smart-skills', title: 'Smart Skills', order: 3, data: [course('spoken-english', 'Spoken English', 1), course('coding-basics', 'Coding Basics', 2)] },
  { _id: 'test-yourself', title: 'Test Yourself', order: 4, data: [course('mock-tests', 'Mock Tests', 1), course('olympiad', 'Olympiad Practice', 2)] },
];

export const fxClasses: CatalogClass[] = [6, 7, 8, 9, 10].map((n, i) => ({ _id: `class-${n}`, title: String(n), order: i + 1, slug: `class-${n}` }));

export const fxSubjects: CatalogSubject[] = [
  { _id: 'maths', title: 'Maths', order: 1, slug: 'maths' },
  { _id: 'physics', title: 'Physics', order: 2, slug: 'physics' },
  { _id: 'chemistry', title: 'Chemistry', order: 3, slug: 'chemistry' },
];

export const fxChapters: CatalogChapter[] = [
  'Mathematical Tools',
  'Rational Numbers',
  'Linear Equations',
  'Polynomials',
  'Coordinate Geometry',
  'Trigonometry',
  'Statistics',
  'Probability',
].map((title, i) => ({ _id: `ch-${i + 1}`, title, order: i + 1, chapter_order: i + 1, slug: title.toLowerCase().replace(/\s+/g, '-') }));

/** Progress per chapter for the journey (01 in progress, others not started). */
export const fxChapterProgress: Record<string, number> = { 'ch-1': 40 };

const v = (id: string, title: string, duration: string, progress = 0) => ({
  _id: id,
  title,
  slug: id,
  video_duration: duration,
  progress,
  is_user_subscribed: true,
});

export const fxProviders: ProviderChannel[] = [
  {
    _id: 'ekluvya',
    title: 'Ekluvya',
    total: 32,
    totalVideos: 32,
    rating_avg: 5,
    rating_count: 1,
    is_most_watched: true,
    data: [
      v('ek-1', 'Direct and Inverse Proportion', '9:41', 100),
      v('ek-2', 'Questions on Direct and Inverse Proportion - 1', '8:26', 62),
      v('ek-3', 'Questions on Direct and Inverse Proportion - 2', '9:13', 18),
      v('ek-4', 'Questions on Direct and Inverse Proportion - 3', '6:38', 9),
      v('ek-5', 'Questions on Direct and Inverse Proportion - 4', '4:29'),
      v('ek-6', 'Percentage and its Applications', '11:02'),
      v('ek-7', 'Ratio and Proportion Shortcuts', '7:48'),
    ],
  },
  {
    _id: 'ahaguru',
    title: 'AhaGuru',
    total: 34,
    totalVideos: 34,
    rating_avg: 5,
    rating_count: 2,
    is_most_loved: true,
    data: [
      v('ag-1', 'V-BODMAS', '21:31'),
      v('ag-2', 'Square and Square Roots of a Number', '15:21'),
      v('ag-3', 'Cube and Cube Roots of a Number', '23:29'),
      v('ag-4', 'Laws of Exponents', '18:35'),
      v('ag-5', 'Rational Numbers Between Two Numbers', '15:47'),
      v('ag-6', 'Prime Factorisation Tricks', '12:10'),
    ],
  },
  {
    _id: 'tutorix',
    title: 'Tutorix',
    total: 37,
    totalVideos: 37,
    rating_avg: 4.8,
    rating_count: 6,
    data: [
      v('tx-1', 'Locating Rational Numbers on Number Line', '3:44'),
      v('tx-2', 'Rational Numbers Between Two Numbers', '6:44'),
      v('tx-3', 'V-BODMAS', '6:42'),
      v('tx-4', 'Square and Square Roots of a Number', '5:43'),
      v('tx-5', 'Laws of Exponents', '4:26'),
      v('tx-6', 'Estimating Square Roots', '5:12'),
    ],
  },
];

export const fxSearch = (q: string): SearchHit[] => {
  const needle = q.trim().toLowerCase();
  const hits: SearchHit[] = [
    ...fxChapters.map((c) => ({ id: c._id, title: c.title, kind: 'chapter' as const, href: `/home/courses?chapter=${c._id}`, subtitle: 'IIT JEE Foundation · Class 8 · Maths' })),
    ...fxProviders.flatMap((p) =>
      p.data.map((vid) => ({ id: vid._id, title: vid.title, kind: 'video' as const, href: `/app/watch/v/${vid._id}`, subtitle: `${p.title} · ${vid.video_duration}` })),
    ),
    ...fxTracks.flatMap((g) => g.data.map((c) => ({ id: c._id, title: c.title, kind: 'course' as const, href: `/home/courses?course=${c._id}`, subtitle: g.title }))),
  ];
  return needle ? hits.filter((h) => h.title.toLowerCase().includes(needle)) : hits.slice(0, 8);
};
