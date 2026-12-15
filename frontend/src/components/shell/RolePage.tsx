import React from 'react';
import { Helmet } from 'react-helmet-async';
import type { Role } from '@/api/types';
import { RoleGuard } from '@/auth/RoleGuard';
import { AppShell } from '@/layouts/AppShell';

export const ALL_ROLES: Role[] = ['student', 'parent', 'teacher', 'schoolAdmin', 'admin'];

/** Signed-in page frame: role guard, app shell, noindex head, single h1. */
export const RolePage: React.FC<{
  roles?: Role[];
  title: string;
  eyebrow?: string;
  actions?: React.ReactNode;
  /** Also readable when signed out (no guard). */
  isPublic?: boolean;
  children: React.ReactNode;
}> = ({ roles = ALL_ROLES, title, eyebrow, actions, isPublic, children }) => {
  const page = (
      <AppShell>
        <Helmet>
          <title>{`${title} | Ekluvya`}</title>
          <meta name="robots" content="noindex" />
        </Helmet>
        <div className="mx-auto max-w-[1400px] ek-enter">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
            <div>
              {eyebrow && <p className="eyebrow">{eyebrow}</p>}
              <h1 className="type-h2 text-ink">{title}</h1>
            </div>
            {actions}
          </div>
          {children}
        </div>
      </AppShell>
  );
  return isPublic ? page : <RoleGuard roles={roles}>{page}</RoleGuard>;
};

export const panel = 'rounded-3xl border border-line bg-surface p-5 shadow-1';
export const field = 'min-h-tap w-full rounded-2xl border border-line bg-canvas px-4 text-sm text-ink placeholder:text-muted';
