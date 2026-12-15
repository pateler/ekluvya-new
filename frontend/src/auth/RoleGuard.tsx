import React, { useEffect } from 'react';
import { Navigate, useLocation } from 'react-router';
import { useSession } from '@/api/hooks';
import type { Role } from '@/api/types';
import { useAppStore } from '@/stores/useAppStore';
import { StatusScreen } from '@/components/ui/States';
import { Skeleton } from '@/components/ui/Toast';
import { useT } from '@/i18n';

/** Where each role lands after login (and when it opens a page it may not use). */
export const HOME_FOR_ROLE: Record<Role, string> = {
  student: '/app',
  parent: '/parent',
  teacher: '/teacher',
  schoolAdmin: '/school-admin',
  admin: '/admin/dashboard',
};

export function homeForRole(role?: Role | null): string {
  return (role && HOME_FOR_ROLE[role]) || '/app';
}

/** Keeps the zustand store's `user` in step with /api/v1/auth/me (reuses the existing session store). */
export function useSessionUser() {
  const query = useSession();
  const setUser = useAppStore((s) => s.setUser);
  useEffect(() => {
    if (query.data) setUser(query.data);
  }, [query.data, setUser]);
  return query;
}

/**
 * Role gate. Not signed in -> /login?redirect=<here>. Wrong role -> 403 screen with a link home.
 * Admins may open every area. SSR renders the skeleton (the session is resolved on the client).
 */
export const RoleGuard: React.FC<{ roles: Role[]; children: React.ReactNode }> = ({ roles, children }) => {
  const { data: user, isLoading, isError } = useSessionUser();
  const location = useLocation();
  const { t } = useT();

  if (isLoading) {
    return (
      <div className="space-y-4 p-6" aria-busy="true" aria-label={t('common.loading')}>
        <Skeleton className="h-8 w-1/3" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  if (isError || !user) {
    const redirect = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?redirect=${redirect}`} replace />;
  }
  if (user.role !== 'admin' && !roles.includes(user.role)) {
    return <StatusScreen code={403} role={roles.map((r) => t(`common.role.${r}` as const)).join(' / ')} />;
  }
  return <>{children}</>;
};
