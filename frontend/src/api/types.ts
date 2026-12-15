/** Domain types for the API modules. Field names follow the server responses (snake_case where the server uses it). */

// ---- Catalogue (old backend /api/home/*) ----
export interface CatalogCourse {
  _id: string;
  title: string;
  slug?: string;
  order?: number;
  profile_picture?: string;
}
/** /api/home/courses: a "stream collection" is a track group (School, College, Smart Skills, Test Yourself). */
export interface TrackGroup {
  _id: string;
  title: string;
  order: number;
  data: CatalogCourse[];
}
export interface CatalogClass {
  _id: string;
  title: string;
  order: number;
  slug?: string;
}
export interface CatalogSubject {
  _id: string;
  title: string;
  order: number;
  slug?: string;
}
export interface CatalogChapter {
  _id: string;
  title: string;
  order: number;
  chapter_order?: number;
  slug?: string;
}
export interface CatalogVideo {
  _id: string;
  title: string;
  slug?: string;
  video_duration: string;
  hls_playlist_url?: string;
  thumbnail_list?: { url?: string; image?: string }[] | string[];
  new_thumbnail_images?: unknown;
  description?: string;
  episode_index?: number;
  progress?: number;
  is_locked?: boolean;
  is_free_preview?: boolean;
  is_user_subscribed?: boolean;
}
/** /api/home/channel-list: one provider row. */
export interface ProviderChannel {
  _id: string;
  title: string;
  data: CatalogVideo[];
  total: number;
  totalVideos?: number;
  rating_avg?: number | null;
  rating_count?: number;
  is_most_watched?: boolean;
  is_most_loved?: boolean;
}
export interface SearchHit {
  id: string;
  title: string;
  slug?: string;
  kind: 'course' | 'chapter' | 'video';
  href: string;
  subtitle?: string;
}

// ---- Learner features (/api/*, sendRsp envelope) ----
export interface GamificationMe {
  stats: {
    xp: number;
    current_streak: number;
    longest_streak: number;
    daily_goal_minutes: number;
    today: { minutes: number; videos_completed: number; checks_answered: number; goal_met: boolean };
    goals_met_total?: number;
  };
  badges: { code: string; earned_at: string }[];
}
export interface Badge {
  code: string;
  title: string;
  title_hi?: string;
  icon?: string;
  threshold: number;
  rule: string;
  xp_reward: number;
  earned?: boolean;
  earned_at?: string | null;
}
export interface ContinueItem {
  video_id: string;
  title: string;
  chapter_title?: string;
  subject?: string;
  provider?: string;
  position_sec: number;
  duration_sec: number;
  percent?: number;
  thumbnail_url?: string;
  updated_at?: string;
}
export interface ChapterProgress {
  chapter_id: string;
  percent_complete: number;
  completed_videos: number;
  total_videos: number;
  videos?: { video_id: string; position_sec: number; duration_sec: number; completed: boolean }[];
}
export interface SaveProgressResult {
  video_id: string;
  position_sec: number;
  duration_sec: number;
  completed: boolean;
  chapter?: { chapter_id: string; percent_complete: number; completed_videos: number; total_videos: number } | null;
  gamification?: { xp: number; current_streak: number; goal_met_today: boolean; new_badges?: { code: string; title: string }[] };
}
export interface WeakTopic {
  topic: string;
  label: string;
  subject: string;
  attempts: number;
  correct: number;
  mastery: number;
  chapter_id?: string;
  rewatch?: { video_id: string; title: string }[];
}
export interface QuickCheck {
  _id: string;
  lessonId?: string;
  triggerSec: number;
  prompt: string;
  options: string[];
  topicTags?: string[];
}
export interface QuickCheckResult {
  correct: boolean;
  correct_answer?: string;
  explanation?: string;
  xp_awarded?: number;
}
export interface Flashcard {
  id: string;
  chapter_slug: string;
  front: string;
  back: string;
  next_review_at?: string;
  interval_days?: number;
  repetitions: number;
}
export interface Note {
  id: string;
  video_id: string;
  chapter_id: string | null;
  timestamp_sec: number;
  content: string;
  created_at: string;
}
export interface Bookmark {
  id: string;
  kind: 'video' | 'chapter' | 'note';
  video_id: string | null;
  chapter_id: string | null;
  title: string | null;
  slug: string | null;
  thumbnail_image: string | null;
  created_at: string;
}
export interface Doubt {
  id: string;
  chapter_id: string;
  video_id: string | null;
  title: string;
  body: string;
  timestamp_sec?: number | null;
  author_name: string;
  is_mine: boolean;
  moderation_status: 'pending' | 'approved' | 'rejected';
  upvote_count: number;
  upvoted: boolean;
  created_at?: string;
  answers: { id: string; body: string; author_name?: string; is_teacher_verified?: boolean; created_at?: string }[];
}
export interface ReminderPrefs {
  enabled: boolean;
  channels: { in_app: boolean; whatsapp: boolean; email: boolean };
  preferred_time: string;
  quiet_hours: { start: string; end: string };
  timezone: string;
  consent_at: string | null;
}
export interface ReminderInboxItem {
  id: string;
  /** Fixtures only: the real /api/reminders/inbox has no text (id, day, read, created_at). */
  title?: string;
  body?: string;
  day?: string;
  created_at: string;
  read?: boolean;
}
export interface StudyPlan {
  exam_name: string;
  exam_date: string;
  hours_per_day: number;
  days_left: number;
  weekly_schedule: { index: number; day: string; chapter_slug: string; task_title: string; minutes: number; completed: boolean }[];
}
export interface LiveSession {
  id: string;
  title: string;
  description: string;
  chapter_slug: string | null;
  faculty_name: string;
  scheduled_at: string;
  duration_min: number;
  capacity: number | null;
  is_cancelled: boolean;
  registered: boolean;
  join_url?: string;
}
export interface StudyGroup {
  id: string;
  name: string;
  invite_code: string;
  member_count: number;
  is_owner?: boolean;
}
export interface Duel {
  id: string;
  opponent_name: string;
  chapter_slug: string;
  status: 'pending' | 'active' | 'completed';
  my_score?: number;
  opponent_score?: number;
}
export interface LeaderboardRow {
  rank: number;
  name: string;
  xp: number;
  is_me?: boolean;
}
export interface TutorMessage {
  role: 'user' | 'assistant';
  content: string;
  citations?: { video_id?: string; title?: string; timestamp_sec?: number }[];
  created_at?: string;
}
export interface TeacherComparisonRow {
  teacher_id: string;
  name: string;
  provider?: string;
  rating_avg: number;
  rating_count: number;
  bayesian_score: number;
  recommended: boolean;
}
export interface ChapterNotePdf {
  id: string;
  title: string;
  pages?: number;
  size_kb?: number;
}

// ---- Account (v1 + old profiles) ----
export type Role = 'student' | 'parent' | 'teacher' | 'schoolAdmin' | 'admin';
export interface SessionUser {
  id: string;
  name: string;
  phone?: string;
  email?: string;
  role: Role;
  classSlug?: string;
  boardCode?: string;
  language: 'en' | 'hi';
  xp: number;
  streakDays: number;
  avatar?: string;
}
export interface LearnerProfile {
  _id: string;
  name: string;
  avatar?: string;
  is_child?: boolean;
  has_pin?: boolean;
  class_name?: string;
}
export interface BillingStatus {
  status: 'none' | 'trialing' | 'active' | 'expired' | 'cancelled';
  planSlug?: string | null;
  trialEndsAt?: string | null;
  currentPeriodEnd?: string | null;
}
export interface Invoice {
  invoiceNumber: string;
  amount: number;
  createdAt: string;
  status: string;
}

// ---- Role dashboards ----
export interface ChildSummary {
  id: string;
  name: string;
  class_name?: string;
}
export interface WeeklyDigest {
  student: { id: string; name: string };
  week: { start: string; end: string };
  minutes_by_day: { day: string; minutes: number }[];
  total_minutes: number;
  videos_completed: number;
  current_streak: number;
  goals_met: number;
  quiz: { attempted: number; correct: number };
  weak_topics: { label: string; mastery: number }[];
}
export interface SchoolAnalytics {
  totals: { students: number; active_students: number; watch_minutes: number; videos_completed: number };
  by_class: { class_name: string; students: number; active: number; minutes: number }[];
  students: { id: string; name: string; class_name: string; minutes: number; videos_completed: number; last_active: string | null }[];
}
export interface Lead {
  _id: string;
  type?: string;
  name: string;
  phone?: string;
  email?: string;
  createdAt: string;
  stage?: string;
}
