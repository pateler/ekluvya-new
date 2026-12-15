/**
 * The ONLY navigation definition of the frame: desktop sidebar, mobile drawer, icon-rail flyout, bottom tab bar,
 * role sections and the command palette's quick jumps all read this file (check:nav enforces it).
 * Targets are the old-site URLs where one exists; `match` lists the other locations that mark an item active.
 *
 * MIGRATION-NOTE (audit phase 3, 2026-12-14): replaces layouts/nav.ts + components/shell/roleNav.ts. Removed
 * duplicate entries (their routes stay alive): Saved (= My List, /saved -> /my-learning/list), Notes (= My List
 * notes tab, /notes -> /my-learning/list?tab=notes), Continue watching (linked from Progress, /continue-watching/all),
 * Learning path (linked from Courses and the Study Planner, /learning-path) and the Promo video / Brochure children
 * (both opened the same /about#resources section).
 */
import { BadgeIndianRupee, BarChart3, BookOpen, BookOpenCheck, Building2, ChartColumnBig, CircleUser, CreditCard, FileBarChart, Flag, Gauge, GraduationCap, Handshake, HelpCircle, Home, KeyRound, LayoutDashboard, LifeBuoy, LogIn, Mail, Megaphone, MessageSquare, Newspaper, Radio, Settings, Star, Tag, UserCog, Users } from 'lucide-react';
import type { TKey } from '@/i18n';
import type { Role } from '@/api/types';

export type NavIcon = React.ComponentType<{ className?: string }>;
export type ShellNavItem = { to: string; label: TKey; icon: NavIcon; end?: boolean; match?: string[] };
export type NavChild = { to: string; label: TKey; match?: string[]; end?: boolean };
export type NavItem = ShellNavItem & {
  children?: NavChild[];
  /** Only for this role (others never see it); logged-out visitors get a sign-in link to `to`. */
  audience?: 'student';
  /** localStorage key that remembers whether the group is expanded. In the icon rail the children open as a flyout. */
  remember?: string;
};
export type NavGroup = { id: string; title: TKey; items: NavItem[] };

export const HOME: NavItem = { to: '/', label: 'shell.nav.home', icon: Home, end: true };
export const COURSES: NavItem = { to: '/home/courses', label: 'shell.nav.courses', icon: BookOpen, match: ['/app/learning-path', '/app/topic'] };
export const TESTS: NavItem = { to: '/quiz', label: 'shell.nav.tests', icon: ChartColumnBig, match: ['/app/tests', '/exam', '/landing', '/setup', '/practice', '/report'] };

/** Student hub. The seven children are also the secondary tab strip of MyLearningLayout. */
export const MY_LEARNING_LINKS: NavChild[] = [
  { to: '/my-learning', label: 'frame.ml.progress', end: true, match: ['/app/continue-watching'] },
  { to: '/my-learning/list', label: 'frame.ml.list', match: ['/app/saved', '/app/notes'] },
  { to: '/my-learning/planner', label: 'frame.ml.planner' },
  { to: '/my-learning/badges', label: 'frame.ml.badges' },
  { to: '/my-learning/groups', label: 'frame.ml.groups' },
  { to: '/my-learning/live', label: 'frame.ml.live' },
  { to: '/reports', label: 'frame.ml.reports', match: ['/app/reports'] },
];
export const MY_LEARNING: NavItem = {
  to: '/my-learning',
  label: 'frame.myLearning',
  icon: GraduationCap,
  audience: 'student',
  remember: 'ek-ml-open',
  children: MY_LEARNING_LINKS,
};
export const PROFILE: NavItem = { to: '/profile', label: 'shell.nav.profile', icon: CircleUser, match: ['/profiles'] };

export const LEARN: NavGroup = { id: 'learn', title: 'frame.learn', items: [HOME, COURSES, TESTS, MY_LEARNING] };

export const EXPLORE: NavGroup = {
  id: 'explore',
  title: 'frame.explore',
  items: [
    { to: '/blog', label: 'frame.blog', icon: Newspaper },
    { to: '/promo-video', label: 'frame.promos', icon: Megaphone, match: ['/brochure', '/about#resources'] },
    {
      to: '/user-guide-web',
      label: 'frame.guides',
      icon: LifeBuoy,
      children: [
        { to: '/user-guide-web', label: 'frame.guideWeb', match: ['/faq#web-guide'] },
        { to: '/user-guide-app', label: 'frame.guideApp', match: ['/faq#app-guide'] },
      ],
    },
    { to: '/#pricing', label: 'frame.pricing', icon: BadgeIndianRupee },
    { to: '/faq', label: 'frame.faq', icon: HelpCircle },
  ],
};

export const COMPANY: NavGroup = {
  id: 'company',
  title: 'frame.company',
  items: [
    { to: '/about-us', label: 'frame.about', icon: Building2, match: ['/about'] },
    { to: '/contact-us', label: 'frame.contact', icon: Mail, match: ['/contact'] },
    { to: '/enterprise-contact', label: 'frame.partner', icon: Handshake, match: ['/for-schools', '/partner-with-us'] },
  ],
};

export const ACCOUNT: NavItem[] = [
  PROFILE,
  { to: '/settings', label: 'shell.menu.settings', icon: Settings, match: ['/change-password', '/account-delete'] },
  { to: '/subscription', label: 'shell.menu.subscription', icon: CreditCard, match: ['/payment', '/payment-status', '/invoices'] },
];

/** The header avatar menu (signed-in users): account shortcuts, then Suggestion box and Log out (AppHeader). */
export const AVATAR_MENU: NavItem[] = [
  { to: '/profile', label: 'shell.menu.profile', icon: CircleUser },
  { to: '/profiles', label: 'shell.menu.profiles', icon: Users },
  { to: '/settings', label: 'shell.menu.settings', icon: Settings },
  { to: '/subscription', label: 'shell.menu.subscription', icon: CreditCard },
];

/* ------------------------------------------------------------------ role sections */

export const PARENT_NAV: NavItem[] = [
  { to: '/parent', label: 'roles.nav.overview', icon: LayoutDashboard, end: true },
  { to: '/parent/results', label: 'roles.nav.reports', icon: BarChart3 },
  { to: '/parent/settings', label: 'roles.nav.settings', icon: Settings },
  { to: '/profiles', label: 'roles.nav.profiles', icon: Users },
];

export const TEACHER_NAV: NavItem[] = [
  { to: '/teacher', label: 'roles.nav.overview', icon: LayoutDashboard, end: true },
  { to: '/teacher/doubts', label: 'roles.nav.doubts', icon: MessageSquare },
  { to: '/teacher/checks', label: 'roles.nav.checks', icon: BookOpenCheck },
  { to: '/teacher/live', label: 'roles.nav.live', icon: Radio },
  { to: '/teacher/resources', label: 'roles.nav.resources', icon: GraduationCap },
  { to: '/teacher/feedback', label: 'roles.nav.feedback', icon: Star },
];

export const SCHOOL_NAV: NavItem[] = [
  { to: '/school-admin', label: 'roles.nav.overview', icon: LayoutDashboard, end: true },
  { to: '/school-admin/reports', label: 'roles.nav.reports', icon: FileBarChart },
];

export const ADMIN_NAV: NavItem[] = [
  { to: '/admin/dashboard', label: 'roles.nav.overview', icon: Gauge, end: true },
  { to: '/admin/dashboard/moderation', label: 'roles.nav.moderation', icon: Flag },
  { to: '/admin/dashboard/leads', label: 'roles.nav.leads', icon: Users },
  { to: '/admin/dashboard/coupons', label: 'roles.nav.coupons', icon: Tag },
  { to: '/admin/dashboard/users', label: 'roles.nav.users', icon: UserCog },
  { to: '/admin/dashboard/staff', label: 'roles.nav.staff', icon: KeyRound }, // MIGRATION-NOTE (audit phase 4)
];

/** The role section of a signed-in non-student; empty for students and visitors. */
export function navForRole(role?: Role | null): NavItem[] {
  switch (role) {
    case 'parent':
      return PARENT_NAV;
    case 'teacher':
      return TEACHER_NAV;
    case 'schoolAdmin':
      return SCHOOL_NAV;
    case 'admin':
      return ADMIN_NAV;
    default:
      return [];
  }
}

/* ------------------------------------------------------------------ menus built from the parts above */

const LOGIN: NavItem = { to: '/login', label: 'frame.login', icon: LogIn };

/** Role-only items: hidden for other roles; logged-out visitors get a sign-in link that comes back here. */
export function visibleItems(items: NavItem[], signedIn: boolean, role?: Role): NavItem[] {
  return items.flatMap((item): NavItem[] => {
    if (!item.audience) return [item];
    if (role && role !== item.audience) return [];
    if (!signedIn && !role) return [{ to: `/login?next=${encodeURIComponent(item.to)}`, label: item.label, icon: item.icon }];
    return [item];
  });
}

/** The grouped sidebar / drawer menu for one visitor, role-only items already filtered. */
export function sidebarGroups(signedIn: boolean, role?: Role): NavGroup[] {
  const groups: NavGroup[] = [LEARN, EXPLORE, COMPANY, { id: 'account', title: 'frame.account', items: signedIn ? ACCOUNT : [LOGIN] }];
  const own = signedIn ? navForRole(role) : [];
  if (own.length) groups.push({ id: 'role', title: `common.role.${role}` as TKey, items: own });
  return groups.map((g) => ({ ...g, items: visibleItems(g.items, signedIn, role) }));
}

/**
 * Phones: Home / Courses / Tests / My Learning / Profile. My Learning is the student hub; a visitor gets the
 * sign-in link to it, and a parent, teacher, school admin or admin gets their own console in that slot.
 */
export function bottomTabs(signedIn: boolean, role?: Role): NavItem[] {
  const own = signedIn && role && role !== 'student' ? navForRole(role)[0] : undefined;
  const fourth: NavItem = own ? { ...own, end: false, match: undefined } : (visibleItems([MY_LEARNING], signedIn, role)[0] ?? MY_LEARNING);
  return [HOME, COURSES, TESTS, { ...fourth, children: undefined }, PROFILE];
}

/** Command palette shortcuts (shown before the visitor types). */
export const PALETTE_JUMPS: NavChild[] = [HOME, COURSES, TESTS, MY_LEARNING_LINKS[1]];

/** Active test for one target against the current location. */
export function isActive(pathname: string, hash: string, item: { to: string; match?: string[]; end?: boolean }): boolean {
  return [item.to, ...(item.match ?? [])].some((target) => {
    const [path, frag] = target.split('#');
    if (frag) return pathname === (path || '/') && hash === `#${frag}`;
    if (path === '/') return pathname === '/' && !hash;
    return pathname === path || (!item.end && pathname.startsWith(`${path}/`));
  });
}
