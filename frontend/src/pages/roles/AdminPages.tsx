import { Logo } from '@/components/brand/Logo';
import React from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, ShieldCheck } from 'lucide-react';
import { moderateDoubt } from '@/api/learner';
import { updateUserRole } from '@/api/roles';
import { useCoupons, useLeads, useModerationQueue, useUsers } from '@/api/hooks';
import type { Lead } from '@/api/types';
import { useSessionUser } from '@/auth/RoleGuard';
import { RolePage, panel } from '@/components/shell/RolePage';
import { Badge } from '@/components/ui/Badge';
import { Button, ButtonLink } from '@/components/ui/Button';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { Skeleton, toast } from '@/components/ui/Toast';
import { useT, type TKey } from '@/i18n';
import { StaffAccountsTab } from './StaffAccountsTab';

const STUDIO_URL = (import.meta.env.VITE_STUDIO_URL as string | undefined) ?? '';
const fmtDate = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString() : '—');

/** /admin/sign-in: admins sign in with the normal OTP flow; the old content studio is a link-out (its login must not run in the browser). */
export const AdminSignInPage: React.FC = () => {
  const { t } = useT();
  const { data } = useSessionUser();
  if (data?.role === 'admin') return <Navigate to="/admin/dashboard" replace />;
  return (
    <div className="flex min-h-[70vh] items-center justify-center bg-canvas px-4">
      <section className={`${panel} w-full max-w-sm text-center`} aria-labelledby="admin-signin">
        <Logo variant="horizontal" height={36} />
        <ShieldCheck className="mx-auto mt-6 h-10 w-10 text-accent" aria-hidden="true" />
        <h1 id="admin-signin" className="type-h3 mt-3 text-ink">
          {t('roles.admin.signIn')}
        </h1>
        <p className="mt-2 text-sm text-muted">{t('roles.admin.signInHelp')}</p>
        <ButtonLink to="/login?redirect=%2Fadmin%2Fdashboard" className="mt-6 w-full">
          {t('common.signIn')}
        </ButtonLink>
        {STUDIO_URL && (
          <a href={STUDIO_URL} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex min-h-tap items-center gap-2 text-sm font-medium text-accent underline">
            {t('roles.admin.studio')} <ExternalLink className="h-4 w-4" aria-hidden="true" />
          </a>
        )}
      </section>
    </div>
  );
};

// MIGRATION-NOTE (audit 2026-12-14): the funnel, CMS-draft and homepage-number panels called /api/v1/admin/*, which was
// dropped with the v1 backend (they failed in production). The overview now summarises the working queues instead.
const Overview: React.FC = () => {
  const { t } = useT();
  const moderation = useModerationQueue();
  const leads = useLeads();
  const coupons = useCoupons();
  const users = useUsers();
  const tiles: { to: string; label: TKey; q: { isLoading: boolean; isError: boolean }; n?: number }[] = [
    { to: '/admin/dashboard/moderation', label: 'roles.nav.moderation', q: moderation, n: moderation.data?.total },
    { to: '/admin/dashboard/leads', label: 'roles.nav.leads', q: leads, n: leads.data?.length },
    { to: '/admin/dashboard/coupons', label: 'roles.nav.coupons', q: coupons, n: coupons.data?.length },
    { to: '/admin/dashboard/users', label: 'roles.nav.users', q: users, n: users.data?.length },
  ];
  return (
    <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {tiles.map((x) => (
        <li key={x.to}>
          <Link to={x.to} className={`${panel} block hover:bg-surface-2`}>
            <p className="text-sm text-muted">{t(x.label)}</p>
            {x.q.isLoading ? <Skeleton className="mt-2 h-8 w-16" /> : <p className="mt-1 text-2xl font-semibold tabular text-ink">{x.q.isError ? '—' : x.n ?? 0}</p>}
          </Link>
        </li>
      ))}
    </ul>
  );
};

const Moderation: React.FC = () => {
  const { t } = useT();
  const qc = useQueryClient();
  const q = useModerationQueue();
  const m = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'approved' | 'rejected' }) => moderateDoubt(id, status),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['moderation'] }),
    onError: () => toast(t('common.errorTitle'), 'error'),
  });
  if (q.isLoading) return <Skeleton className="h-48" />;
  if (q.isError) return <ErrorState onRetry={() => q.refetch()} />;
  if (!q.data?.items.length) return <EmptyState title={t('roles.admin.queueEmpty')} />;
  return (
    <ul className="space-y-3">
      {q.data.items.map((d) => (
        <li key={d.id} className={`${panel} flex flex-wrap items-start gap-3`}>
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold text-ink">{d.title}</h2>
            <p className="mt-1 text-sm text-muted">{d.body}</p>
            <p className="mt-1 text-xs text-muted">{d.author_name}</p>
          </div>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => m.mutate({ id: d.id, status: 'approved' })}>
              {t('roles.admin.approve')}
            </Button>
            <Button size="sm" variant="danger" onClick={() => m.mutate({ id: d.id, status: 'rejected' })}>
              {t('roles.admin.reject')}
            </Button>
          </div>
        </li>
      ))}
    </ul>
  );
};

const Leads: React.FC = () => {
  const { t } = useT();
  const q = useLeads();
  const cols: Column<Lead>[] = [
    { key: 'name', header: t('common.name'), value: (r) => r.name, sortable: true },
    { key: 'phone', header: t('roles.admin.phone'), value: (r) => r.phone ?? '' },
    { key: 'email', header: 'Email', value: (r) => r.email ?? '' },
    { key: 'type', header: t('roles.admin.source'), value: (r) => r.type ?? '', sortable: true },
    { key: 'stage', header: t('common.status'), value: (r) => r.stage ?? '', sortable: true },
    { key: 'date', header: t('common.date'), value: (r) => r.createdAt, render: (r) => fmtDate(r.createdAt), sortable: true },
  ];
  if (q.isLoading) return <Skeleton className="h-64" />;
  if (q.isError) return <ErrorState onRetry={() => q.refetch()} />;
  return <DataTable caption={t('roles.nav.leads')} rows={q.data ?? []} columns={cols} rowKey={(r) => r._id} csvName="leads.csv" />;
};

const Coupons: React.FC = () => {
  const { t } = useT();
  const q = useCoupons();
  type Row = NonNullable<typeof q.data>[number];
  const cols: Column<Row>[] = [
    { key: 'code', header: t('roles.admin.code'), value: (r) => r.code, sortable: true },
    { key: 'percent', header: '%', value: (r) => r.percent, numeric: true, sortable: true },
    { key: 'uses', header: t('roles.admin.uses'), value: (r) => r.uses, render: (r) => `${r.uses} / ${r.max_uses}`, numeric: true, sortable: true },
    { key: 'expires', header: t('roles.admin.expires'), value: (r) => r.expires_at, render: (r) => fmtDate(r.expires_at), sortable: true },
    { key: 'active', header: t('common.status'), value: (r) => (r.active ? 1 : 0), render: (r) => <Badge tone={r.active ? 'success' : 'neutral'}>{r.active ? t('roles.admin.active') : t('roles.admin.inactive')}</Badge> },
  ];
  if (q.isLoading) return <Skeleton className="h-48" />;
  if (q.isError) return <ErrorState onRetry={() => q.refetch()} />;
  return <DataTable caption={t('roles.nav.coupons')} rows={q.data ?? []} columns={cols} rowKey={(r) => r.code} csvName="coupons.csv" />;
};

const ROLES = ['student', 'parent', 'teacher', 'schoolAdmin', 'admin'] as const;
const UsersTab: React.FC = () => {
  const { t } = useT();
  const qc = useQueryClient();
  const q = useUsers();
  const m = useMutation({
    mutationFn: ({ id, role }: { id: string; role: string }) => updateUserRole(id, role),
    onSuccess: () => (toast(t('common.saved'), 'success'), qc.invalidateQueries({ queryKey: ['users'] })),
    onError: () => toast(t('common.errorTitle'), 'error'),
  });
  type Row = NonNullable<typeof q.data>[number];
  const cols: Column<Row>[] = [
    { key: 'name', header: t('common.name'), value: (r) => r.name, sortable: true },
    { key: 'phone', header: t('roles.admin.phone'), value: (r) => r.phone },
    {
      key: 'role',
      header: t('roles.admin.role'),
      value: (r) => r.role,
      sortable: true,
      render: (r) => (
        <select
          aria-label={`${t('roles.admin.role')} · ${r.name}`}
          defaultValue={r.role}
          onChange={(e) => window.confirm(t('roles.admin.confirmRole', { name: r.name, role: e.target.value })) ? m.mutate({ id: r.id, role: e.target.value }) : (e.target.value = r.role)}
          className="min-h-tap rounded-xl border border-line bg-surface px-2 text-sm text-ink"
        >
          {ROLES.map((role) => (
            <option key={role} value={role}>
              {t(`common.role.${role}` as TKey)}
            </option>
          ))}
        </select>
      ),
    },
    { key: 'status', header: t('common.status'), value: (r) => r.status },
    { key: 'created', header: t('common.date'), value: (r) => r.created_at, render: (r) => fmtDate(r.created_at), sortable: true },
  ];
  if (q.isLoading) return <Skeleton className="h-64" />;
  if (q.isError) return <ErrorState onRetry={() => q.refetch()} />;
  return <DataTable caption={t('roles.nav.users')} rows={q.data ?? []} columns={cols} rowKey={(r) => r.id} csvName="users.csv" />;
};

const TABS: Record<string, { title: TKey; el: React.FC }> = {
  '': { title: 'roles.admin.title', el: Overview },
  moderation: { title: 'roles.nav.moderation', el: Moderation },
  leads: { title: 'roles.nav.leads', el: Leads },
  coupons: { title: 'roles.nav.coupons', el: Coupons },
  users: { title: 'roles.nav.users', el: UsersTab },
  // MIGRATION-NOTE (audit phase 4): teacher/parent username logins.
  staff: { title: 'roles.nav.staff', el: StaffAccountsTab },
};

/** /admin/dashboard(/:tab): overview, moderation, leads, coupons, users. */
export const AdminConsolePage: React.FC = () => {
  const { t } = useT();
  const { tab = '' } = useParams();
  const entry = TABS[tab];
  const El = entry?.el;
  return (
    <RolePage roles={['admin']} title={t(entry?.title ?? 'common.notFoundTitle')}>
      {El ? <El /> : <EmptyState title={t('common.notFoundBody')} />}
    </RolePage>
  );
};
