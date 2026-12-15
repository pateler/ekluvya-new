export const BRAND = {
  name: 'Ekluvya',
  tagline: "India's Educational OTT Platform",
  legalEntity: 'M/s Kenexcel Software Pvt. Ltd',
  supportPhone: '+91 7815997070',
  supportEmail: 'support@ekluvya.guru',
  androidPackage: 'com.ekluvya.android',
  playStoreUrl: 'https://play.google.com/store/apps/details?id=com.ekluvya.android',
  iosAppId: '6746069679',
  appStoreUrl: 'https://apps.apple.com/us/app/ekluvya/id6746069679',
  whatsappUrl: 'https://wa.me/917815997070',
  social: {
    facebook: 'https://www.facebook.com/share/16uQVsSyUB/?mibextid=wwXIfr',
    x: 'https://x.com/LearnLykEkluvya',
    linkedin: 'https://www.linkedin.com/company/ekluvya-guru/',
    youtube: 'https://www.youtube.com/@ekluvya2801',
    instagram: 'https://www.instagram.com/ekluvya.guru',
  },
} as const;

export const LEGACY_REDIRECTS: Record<string, string> = {
  '/app/courses': '/home/courses', // new-site alias → old-site Courses URL
  '/about-us': '/about',
  '/contact-us': '/contact',
  '/enterprise-contact': '/for-schools',
  '/register': '/login',
  // New-site paths that duplicated an old-site page → the old URL (old-new switch, batch a/b)
  '/signup': '/login',
  '/onboarding': '/login',
  '/pricing': '/#pricing',
  '/courses': '/home/courses',
  // Account screens live at their old URLs again
  '/app/profile': '/profile',
  '/app/settings': '/settings',
  '/app/settings/password': '/change-password',
  '/app/settings/delete': '/account-delete',
  '/promo-video': '/about#resources',
  '/brochure': '/about#resources',
  '/user-guide-web': '/faq#web-guide',
  '/user-guide-app': '/faq#app-guide',
  // MIGRATION-NOTE (audit 2026-12-14): new-site pages built on the dropped /api/v1 backend or its SSR payload (they
  // rendered empty or failed in production) go to the working old-backed page. Not old-site URLs.
  '/exams/jee': '/exam',
  '/exams/neet': '/exam',
  '/faculty': '/about',
  '/results': '/about',
  '/paywall': '/subscription',
  '/app/planner': '/my-learning/planner',
  '/app/practice': '/landing',
  '/admin/funnel': '/admin/dashboard',
  '/admin/cms': '/admin/dashboard',
  '/diagnostic': '/landing',
};

export const PARTNER_LOGOS = [
  { name: 'AhaGuru', slug: 'ahaguru' },
  { name: 'T.I.M.E.', slug: 'time' },
  { name: 'Tutorix', slug: 'tutorix' },
  { name: 'Tutorac Academy', slug: 'tutorac' },
  { name: 'Ratna Sagar', slug: 'ratnasagar' },
] as const;

export const FUNNEL_STEPS = [
  'visit',
  'selector_used',
  'free_lesson_played',
  'otp_signup',
  'trial_started',
  'paid_conversion',
] as const;

export type FunnelStep = (typeof FUNNEL_STEPS)[number];

export const USER_ROLES = ['student', 'parent', 'teacher', 'schoolAdmin', 'admin'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const LANGUAGES = ['en', 'hi'] as const;
export type Language = (typeof LANGUAGES)[number];

/**
 * Old-frontend URL patterns (ekluvya/ekluvya/frontend App.tsx) and their new homes.
 * `:name` matches one path segment and is copied into the target; a trailing `/*` matches the rest.
 * The server answers these with a 301; the client router covers in-app navigation.
 */
export const PATTERN_REDIRECTS: readonly { from: string; to: string }[] = [
  // MIGRATION-NOTE (audit 2026-12-14): straight to /home/courses (was /app/courses, itself a redirect: two hops).
  { from: '/chapter/:chapterNumber', to: '/home/courses' },
  { from: '/watch/:chapterNumber/:videoId', to: '/app/watch/v/:videoId' },
  { from: '/topic/:topicId', to: '/app/topic/:topicId' },
  { from: '/learning-path', to: '/app/learning-path' },
  { from: '/quiz', to: '/app/tests' },
  // MIGRATION-NOTE (audit phase 3): Notes and Saved are tabs of My List (sidebar duplicates removed).
  { from: '/notes', to: '/my-learning/list?tab=notes' },
  { from: '/saved', to: '/my-learning/list' },
  { from: '/reports', to: '/app/reports' },
  { from: '/community', to: '/app/community' },
  // The old local test engine was unreachable; its URL starts the current flow.
  { from: '/test', to: '/setup' },
  { from: '/continue-watching/all', to: '/app/continue-watching' },
  { from: '/app/exam', to: '/exam' },
  { from: '/app/exam/:step', to: '/exam/:step' },
  { from: '/video-player', to: '/videos' },
  // MIGRATION-NOTE (audit 2026-12-14): dropped v1 pages with a path parameter (see LEGACY_REDIRECTS above).
  { from: '/classes/:classSlug', to: '/home/courses' },
  { from: '/courses/:courseSlug', to: '/home/courses' },
  { from: '/subjects/:subject/:chapterSlug', to: '/home/courses' },
  { from: '/faculty/:slug', to: '/about' },
  { from: '/app/watch/:courseSlug', to: '/home/courses' },
];

/**
 * MIGRATION-NOTE (audit phase 3): a target may carry its own query (/notes -> /my-learning/list?tab=notes); the
 * request's query is appended with `&` then, never a second `?`.
 */
export function withSearch(target: string, search: string): string {
  const qs = search.startsWith('?') ? search.slice(1) : search;
  if (!qs) return target;
  return `${target}${target.includes('?') ? '&' : '?'}${qs}`;
}

/** Fill `:name` placeholders in a redirect target. Values are URI-encoded so a param can't inject a path. */
export function fillRedirectTarget(to: string, params: Record<string, string | undefined>): string {
  return to.replace(/:([A-Za-z]+)/g, (_, name: string) => encodeURIComponent(params[name] ?? ''));
}

/** The new URL for an old-site path, or undefined. Same rules as LEGACY_REDIRECTS plus PATTERN_REDIRECTS. */
export function resolveLegacyRedirect(pathname: string): string | undefined {
  const exact = LEGACY_REDIRECTS[pathname];
  if (exact) return exact;
  const parts = pathname.replace(/\/+$/, '').split('/');
  for (const { from, to } of PATTERN_REDIRECTS) {
    const pattern = from.split('/');
    const splat = pattern[pattern.length - 1] === '*';
    if (splat ? parts.length < pattern.length - 1 : parts.length !== pattern.length) continue; // like react-router, `/*` may be empty
    const params: Record<string, string> = {};
    const ok = pattern.every((seg, i) => {
      if (seg === '*') return true;
      if (seg.startsWith(':')) {
        if (!parts[i]) return false;
        try {
          params[seg.slice(1)] = decodeURIComponent(parts[i]);
        } catch {
          return false;
        }
        return true;
      }
      return seg === parts[i];
    });
    if (ok) return fillRedirectTarget(to, params);
  }
  return undefined;
}
