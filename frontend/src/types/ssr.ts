export interface SsrCourse {
  slug: string;
  title: string;
  description: string;
  classSlug: string;
  classLabel: string;
  boardCode: string;
  boardLabel: string;
  subjectSlug: string;
  subjectLabel: string;
  examTag?: string;
  facultySlug: string;
  facultyName: string;
  language: string;
  totalDurationSec: number;
  lessonCount: number;
  isRecommendedTeacher?: boolean;
  ratingAvg: number;
  ratingCount?: number;
}

export interface SsrChapter {
  slug: string;
  subjectSlug: string;
  classSlug: string;
  boardCode: string;
  title: string;
  titleHi?: string;
  aiSummary?: string;
  keyConcepts: string[];
}

export interface SsrFaculty {
  slug: string;
  name: string;
  credentials: string;
  experienceYears: number;
  bio: string;
  subjects: string[];
  ratingAvg: number;
  ratingCount?: number;
}

export interface SsrBlogPost {
  slug: string;
  title: string;
  excerpt: string;
  contentMd: string;
  authorName?: string;
  tags: string[];
  publishedAt?: string;
}

export interface SsrPlan {
  slug: string;
  name: string;
  tier: 'free' | 'individual' | 'family' | 'enterprise';
  monthlyInr?: number;
  quarterlyInr?: number;
  yearlyInr?: number;
  priceTodoNote?: string;
  description: string;
  features: string[];
  highlighted?: boolean;
}

export interface SsrPayload {
  siteStats: {
    lessonsCount: number;
    partnerSchoolsCount: number;
    facultyCount: number;
    studentsLabel: string;
  };
  featuredCourses: SsrCourse[];
  plans: SsrPlan[];
  courses: SsrCourse[];
  chapters: SsrChapter[];
  faculty: SsrFaculty[];
  blogs: SsrBlogPost[];
  liveSessions: Array<{
    _id: string;
    title: string;
    chapterSlug?: string;
    facultyName: string;
    scheduledAt: string;
    durationMin: number;
  }>;
  activeCourseDetail?: {
    course: SsrCourse;
    lessons: Array<{
      _id: string;
      order: number;
      title: string;
      durationSec: number;
      isFree: boolean;
      ratingAvg: number;
    }>;
    chapters: SsrChapter[];
    quickCheck?: {
      prompt: string;
      options: string[];
      correctAnswer: string;
      explanation: string;
    } | null;
    compTeachers?: SsrCourse[];
  } | null;
  activeChapterDetail?: {
    chapter: SsrChapter;
    lessons: Array<{
      _id: string;
      order: number;
      title: string;
      durationSec: number;
      isFree: boolean;
      ratingAvg: number;
    }>;
    questions: Array<{
      _id: string;
      prompt: string;
      options: string[];
      correctAnswer: string;
      explanation: string;
      difficulty: number;
    }>;
  } | null;
}
