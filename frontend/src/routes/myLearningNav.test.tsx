// check:layout: the student's "My Learning" group and its seven children; absent for every other role.
import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { SidebarNav } from '@/layouts/Sidebar';
import { MY_LEARNING_LINKS } from '@/layouts/navConfig';
import type { Role } from '@/api/types';

const CHILDREN = ['/my-learning', '/my-learning/list', '/my-learning/planner', '/my-learning/badges', '/my-learning/groups', '/my-learning/live', '/reports'];

const render = (url: string, signedIn: boolean, role?: Role) =>
  renderToString(
    <MemoryRouter initialEntries={[url]}>
      <SidebarNav label="Main" signedIn={signedIn} role={role} />
    </MemoryRouter>,
  );

describe('My Learning sidebar group', () => {
  it('has exactly the seven children in order', () => {
    expect(MY_LEARNING_LINKS.map((l) => l.to)).toEqual(CHILDREN);
  });

  it('student: group after Courses, expanded on its routes, every child linked, active child marked', () => {
    const html = render('/my-learning/planner', true, 'student');
    expect(html).toContain('data-nav="/my-learning"');
    expect(html.indexOf('href="/home/courses"')).toBeLessThan(html.indexOf('data-nav="/my-learning"'));
    for (const to of CHILDREN) expect(html).toContain(`href="${to}"`);
    expect(html).toMatch(/href="\/my-learning\/planner" aria-current="page"|aria-current="page"[^>]*href="\/my-learning\/planner"/);
    expect(html).toContain('href="/quiz"'); // Tests stays
  });

  it('student on another page: the group is collapsed but present', () => {
    const html = render('/home/courses', true, 'student');
    expect(html).toContain('data-nav="/my-learning"');
    expect(html).not.toContain('href="/my-learning/list"');
  });

  it('logged out: a sign-in link that returns to My Learning', () => {
    const html = render('/', false);
    expect(html).toContain('href="/login?next=%2Fmy-learning"');
    expect(html).not.toContain('href="/my-learning/list"');
  });

  for (const role of ['parent', 'teacher', 'schoolAdmin', 'admin'] as Role[]) {
    it(`${role}: no My Learning group or children`, () => {
      const html = render('/my-learning', true, role);
      expect(html).not.toContain('data-nav="/my-learning"');
      expect(html).not.toContain('next=%2Fmy-learning');
      for (const to of CHILDREN.slice(1)) expect(html).not.toContain(`href="${to}"`);
    });
  }
});
