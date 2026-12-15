import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StaticRouter } from 'react-router';
import type { Role } from '@/api/types';
import { HOME_FOR_ROLE, RoleGuard, homeForRole } from './RoleGuard';

const ROLES: Role[] = ['student', 'parent', 'teacher', 'schoolAdmin', 'admin'];
// Each console and who may open it (admins may open everything).
const AREAS: { path: string; roles: Role[] }[] = [
  { path: '/app', roles: ['student'] },
  { path: '/parent', roles: ['parent'] },
  { path: '/teacher', roles: ['teacher'] },
  { path: '/school-admin', roles: ['schoolAdmin'] },
  { path: '/admin/dashboard', roles: ['admin'] },
];

function renderAs(role: Role | null, roles: Role[], path: string) {
  const qc = new QueryClient();
  if (role) qc.setQueryData(['me'], { id: 'u1', name: 'Test', role });
  else qc.setQueryDefaults(['me'], { retry: false });
  return renderToStaticMarkup(
    <QueryClientProvider client={qc}>
      <StaticRouter location={path}>
        <RoleGuard roles={roles}>
          <p>AREA-CONTENT</p>
        </RoleGuard>
      </StaticRouter>
    </QueryClientProvider>,
  );
}

describe('RoleGuard', () => {
  for (const role of ROLES) {
    for (const area of AREAS) {
      const allowed = role === 'admin' || area.roles.includes(role);
      it(`${role} ${allowed ? 'opens' : 'is refused'} ${area.path}`, () => {
        const html = renderAs(role, area.roles, area.path);
        expect(html.includes('AREA-CONTENT')).toBe(allowed);
        if (!allowed) expect(html).toContain('You do not have access');
      });
    }
  }

  it('every role has a home, and the home is an area it may open', () => {
    for (const role of ROLES) {
      const home = homeForRole(role);
      expect(home).toBe(HOME_FOR_ROLE[role]);
      const area = AREAS.find((a) => a.path === home)!;
      expect(role === 'admin' || area.roles.includes(role)).toBe(true);
    }
    expect(homeForRole(null)).toBe('/app');
  });
});
