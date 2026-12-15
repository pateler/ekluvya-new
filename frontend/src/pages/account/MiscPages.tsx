import React, { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router';
import { useMutation } from '@tanstack/react-query';
import { homeForRole, useSessionUser } from '@/auth/RoleGuard';
import { RolePage, field, panel } from '@/components/shell/RolePage';
import { linkChild } from '@/api/account';
import { Button } from '@/components/ui/Button';
import { Skeleton, toast } from '@/components/ui/Toast';
import { useT } from '@/i18n';
import { useAppStore } from '@/stores/useAppStore';

// ---------- /dashboard, /auth/callback ----------
/** Old /dashboard: send each role to its home. */
export const DashboardRedirect: React.FC = () => {
  const { data, isLoading, isError } = useSessionUser();
  if (isLoading) return <Skeleton className="m-8 h-40" />;
  if (isError || !data) return <Navigate to="/login?redirect=%2Fdashboard" replace />;
  return <Navigate to={homeForRole(data.role)} replace />;
};

// ---------- /consent (guardian link, DPDP) ----------
export const GuardianConsentPage: React.FC = () => {
  const { t } = useT();
  const user = useAppStore((s) => s.user);
  const [code, setCode] = useState('');
  const [agree, setAgree] = useState(false);
  const m = useMutation({ mutationFn: () => linkChild(code.trim()), onError: () => toast(t('account.consent.badCode'), 'error') });
  const isParent = user?.role === 'parent';
  useEffect(() => {
    if (m.isSuccess) toast(t('account.consent.linked'), 'success');
  }, [m.isSuccess, t]);
  return (
    <RolePage title={t('account.consent.title')}>
      <div className={`${panel} max-w-xl space-y-4`}>
        <p className="text-sm text-muted">{t('account.consent.body')}</p>
        {isParent ? (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (agree && code.trim()) m.mutate();
            }}
          >
            <label className="block text-sm font-medium text-ink">
              {t('account.consent.code')}
              <input value={code} onChange={(e) => setCode(e.target.value)} maxLength={12} autoComplete="off" className={`${field} mt-1 uppercase tabular`} />
            </label>
            <label className="flex items-start gap-2 text-sm text-ink">
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-1 h-4 w-4 accent-(--ek-accent)" />
              {t('account.consent.agree')}
            </label>
            <Button type="submit" disabled={!agree || !code.trim()} isLoading={m.isPending}>
              {t('account.consent.link')}
            </Button>
            {m.isSuccess && (
              <p role="status" className="text-sm font-medium text-success">
                {t('account.consent.linked')}
              </p>
            )}
          </form>
        ) : (
          <p className="rounded-2xl bg-indigo-soft p-3 text-sm text-indigo">{t('account.consent.studentHint')}</p>
        )}
        <Link to="/privacy-policy" className="inline-flex min-h-tap items-center text-sm font-medium text-accent underline">
          {t('marketing.lander.privacy')}
        </Link>
      </div>
    </RolePage>
  );
};
