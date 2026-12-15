import { matchPath } from 'react-router';
import { LEGACY_REDIRECTS, PATTERN_REDIRECTS, fillRedirectTarget } from '@/shared/constants';

/**
 * Old-frontend URLs (ekluvya/ekluvya/frontend App.tsx) that are not in LEGACY_REDIRECTS (those get a server 301).
 * The table lives in src/shared/constants.ts (PATTERN_REDIRECTS) so the server can 301 them on full loads; the client
 * sends in-app navigation to the new home with a replace navigation; the query string is kept.
 */
// MIGRATION-NOTE: My Learning B7 serves /reports itself (route in App.tsx), so the client no longer redirects it. The
// server reads the frozen src/shared table and still 301s full loads of /reports to /app/reports (same page).
const SERVED_HERE = new Set(['/reports']);
export const CLIENT_REDIRECTS: { from: string; to: (p: Record<string, string | undefined>) => string }[] =
  PATTERN_REDIRECTS.filter(({ from }) => !SERVED_HERE.has(from)).map(({ from, to }) => ({ from, to: (p) => fillRedirectTarget(to, p) }));

/** Every page route that renders real content (no initialData needed). Used by the router and the SSR 404 check. */
export const KNOWN_PATTERNS = [
  // public
  '/', '/for-parents', '/for-schools', '/partner-with-us',
  '/blog', '/doubt-solver', '/doubt-solver/:shareSlug', '/about', '/contact', '/faq',
  '/videos', '/e-learning', '/e-learning/thanks', '/study-online', '/study-online/thanks',
  ...(import.meta.env.DEV ? ['/design-system'] : []),
  '/privacy-policy', '/cookie-policy', '/refund-and-cancellation-policy', '/delivery-policy', '/grievance-redressal-policy',
  '/terms-of-service', '/gdpr-compliance', '/trademark-policy', '/anti-spam-policy', '/compliance', '/ipr-complaints', '/security',
  // auth / account
  '/login', '/auth/callback', '/dashboard', '/profiles', '/subscription', '/payment',
  '/payment-status', '/device-limit', '/consent',
  // learner app
  '/home/courses', '/home/courses/:courseSlug', '/home/courses/:courseSlug/:classSlug', '/home/courses/:courseSlug/:classSlug/:subjectSlug',
  '/home/courses/:courseSlug/:classSlug/:subjectSlug/:chapterSlug',
  '/app', '/app/watch/v/:videoId', '/app/tests',
  '/app/saved', '/app/notes', '/app/doubts', '/app/live', '/app/social', '/app/revise', '/app/search', '/app/reports',
  '/app/reports/:id', '/app/community', '/my-learning', '/my-learning/list', '/my-learning/planner', '/my-learning/planner/new', '/my-learning/planner/:id', '/my-learning/planner/:id/edit', '/my-learning/badges', '/my-learning/groups', '/my-learning/groups/:id', '/my-learning/live', '/reports', '/app/learning-path', '/app/topic/:topicId', '/app/continue-watching', '/exam',
  '/exam/:step', '/profile', '/settings', '/change-password', '/account-delete', '/invoices', '/landing', '/setup', '/practice', '/report/:id',
  // role consoles
  '/parent', '/parent/*', '/teacher', '/teacher/:tab', '/teacher/students/:studentId', '/school-admin', '/school-admin/reports', '/admin/sign-in',
  '/admin/dashboard', '/admin/dashboard/:tab',
];
// MIGRATION-NOTE (audit 2026-12-14): dropped v1 pages and paths already in LEGACY_REDIRECTS (/courses, /pricing,
// /signup, /onboarding) left this list; isKnownPath still accepts every redirect source.

export function isKnownPath(pathname: string): boolean {
  if (LEGACY_REDIRECTS[pathname]) return true;
  return [...KNOWN_PATTERNS, ...CLIENT_REDIRECTS.map((r) => r.from)].some((p) => matchPath({ path: p, end: true }, pathname));
}
