// check:nav (audit phase 3): navConfig.ts is the one menu model. For every audience (visitor, student, parent,
// teacher, school admin, admin) the sidebar has no duplicate or overlapping entry, every link lands on a real page in
// at most one redirect hop, the student menu is exactly the agreed list, and the bottom tab bar has its five tabs.
import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { SidebarNav, BottomTabBar } from '@/layouts/Sidebar';
import { bottomTabs, sidebarGroups, type NavGroup } from '@/layouts/navConfig';
import { resolveLegacyRedirect, withSearch } from '@/shared/constants';
import { isKnownPath } from './paths';
import { translate } from '@/i18n';
import type { Role } from '@/api/types';

type Audience = { name: string; signedIn: boolean; role?: Role };
const AUDIENCES: Audience[] = [
  { name: 'visitor', signedIn: false },
  { name: 'student', signedIn: true, role: 'student' },
  { name: 'parent', signedIn: true, role: 'parent' },
  { name: 'teacher', signedIn: true, role: 'teacher' },
  { name: 'schoolAdmin', signedIn: true, role: 'schoolAdmin' },
  { name: 'admin', signedIn: true, role: 'admin' },
];

const en = (key: string) => translate('en', key as never);
const links = (groups: NavGroup[]) => groups.flatMap((g) => g.items.flatMap((i) => (i.children ? i.children.map((c) => c.to) : [i.to])));
/** Where a link really lands: one redirect hop at most, query dropped, hash kept (sections of one page). */
const landing = (to: string) => {
  const [pathAndQuery, hash] = to.split('#');
  const path = pathAndQuery.split('?')[0] || '/';
  if (path === '/login') return to; // the sign-in link of each role-only item carries its own ?next
  const hop = resolveLegacyRedirect(path);
  const final = hop ?? (hash ? `${path}#${hash}` : path);
  return final.replace(/\?.*?(?=#|$)/, '');
};

describe('navConfig: one menu model, no duplicates', () => {
  for (const a of AUDIENCES) {
    describe(a.name, () => {
      const groups = sidebarGroups(a.signedIn, a.role);
      const all = links(groups);

      it('no two sidebar entries land on the same page', () => {
        const seen = new Map<string, string>();
        const dups: string[] = [];
        for (const to of all) {
          const at = landing(to);
          if (seen.has(at)) dups.push(`${seen.get(at)} and ${to} both open ${at}`);
          seen.set(at, to);
        }
        expect(dups).toEqual([]);
      });

      it('every entry opens a real page in at most one redirect hop', () => {
        for (const to of all) {
          const path = to.split(/[?#]/)[0] || '/';
          expect(isKnownPath(path), `${to} is not a route`).toBe(true);
          const hop = resolveLegacyRedirect(path);
          if (hop) {
            const next = hop.split(/[?#]/)[0] || '/';
            expect(resolveLegacyRedirect(next), `${to} -> ${hop} redirects again`).toBeUndefined();
            expect(isKnownPath(next), `${to} -> ${hop} is not a route`).toBe(true);
          }
        }
      });

      it('bottom tab bar: five tabs, each a real page', () => {
        const tabs = bottomTabs(a.signedIn, a.role);
        expect(tabs).toHaveLength(5);
        expect(new Set(tabs.map((t) => landing(t.to))).size).toBe(5);
        for (const t of tabs) expect(isKnownPath(t.to.split(/[?#]/)[0]), t.to).toBe(true);
      });

      it('sidebar renders without the removed duplicates', () => {
        const html = renderToString(
          <MemoryRouter initialEntries={['/']}>
            <SidebarNav label="Main" signedIn={a.signedIn} role={a.role} />
          </MemoryRouter>,
        );
        for (const gone of ['/app/saved', '/notes', '/app/notes', '/learning-path', '/app/learning-path', '/app/continue-watching', '/continue-watching/all', '/brochure'])
          expect(html).not.toContain(`href="${gone}"`);
      });
    });
  }

  it('student sidebar is exactly the agreed menu', () => {
    const groups = sidebarGroups(true, 'student');
    const shape = groups.map((g) => [en(g.title), g.items.map((i) => (i.children && i.remember ? `${en(i.label)}: ${i.children.map((c) => en(c.label)).join(', ')}` : en(i.label)))]);
    expect(shape).toEqual([
      ['Learn', ['Home', 'Courses', 'Tests', 'My Learning: Progress, My List, Study Planner, Badges, Study Groups, Live Classes, Reports']],
      ['Explore', ['Blog', 'Promos', 'User guides', 'Plans / Pricing', 'FAQ']],
      ['Company', ['About us', 'Contact us', 'Partner with us']],
      ['Account', ['Profile', 'Settings', 'Subscription']],
    ]);
  });

  it('each signed-in non-student gets exactly one role section; students and visitors none', () => {
    for (const a of AUDIENCES) {
      const roleGroups = sidebarGroups(a.signedIn, a.role).filter((g) => g.id === 'role');
      expect(roleGroups.length, a.name).toBe(a.signedIn && a.role !== 'student' ? 1 : 0);
    }
  });

  it('bottom tabs: Home / Courses / Tests / My Learning / Profile (role console in the 4th slot for staff)', () => {
    expect(bottomTabs(true, 'student').map((t) => en(t.label))).toEqual(['Home', 'Courses', 'Tests', 'My Learning', 'Profile']);
    expect(bottomTabs(false).map((t) => t.to)).toEqual(['/', '/home/courses', '/quiz', '/login?next=%2Fmy-learning', '/profile']);
    expect(bottomTabs(true, 'parent')[3].to).toBe('/parent');
    expect(bottomTabs(true, 'teacher')[3].to).toBe('/teacher');
    expect(bottomTabs(true, 'schoolAdmin')[3].to).toBe('/school-admin');
    expect(bottomTabs(true, 'admin')[3].to).toBe('/admin/dashboard');
    const html = renderToString(
      <MemoryRouter initialEntries={['/my-learning/planner']}>
        <BottomTabBar signedIn role="student" />
      </MemoryRouter>,
    );
    expect(html).toMatch(/aria-current="page"[^>]*href="\/my-learning"/);
  });

  it('removed entries keep their routes alive', () => {
    expect(resolveLegacyRedirect('/notes')).toBe('/my-learning/list?tab=notes');
    expect(resolveLegacyRedirect('/saved')).toBe('/my-learning/list');
    expect(resolveLegacyRedirect('/learning-path')).toBe('/app/learning-path');
    expect(resolveLegacyRedirect('/continue-watching/all')).toBe('/app/continue-watching');
    for (const p of ['/app/saved', '/app/notes', '/app/learning-path', '/app/continue-watching', '/my-learning/list']) expect(isKnownPath(p), p).toBe(true);
    expect(withSearch('/my-learning/list?tab=notes', '?q=x')).toBe('/my-learning/list?tab=notes&q=x');
    expect(withSearch('/app/tests', '?a=1')).toBe('/app/tests?a=1');
    expect(withSearch('/app/tests', '')).toBe('/app/tests');
  });
});
