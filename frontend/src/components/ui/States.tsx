import React from 'react';
import { AlertTriangle, Inbox, Lock, RotateCcw, WifiOff } from 'lucide-react';
import { useT } from '@/i18n';
import { ButtonLink } from './Button';

export const EmptyState: React.FC<{
  title?: string;
  body?: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}> = ({ title, body, icon, action, className = '' }) => {
  const { t } = useT();
  return (
    <div className={`flex flex-col items-center justify-center rounded-3xl border border-dashed border-line bg-surface-2 px-6 py-10 text-center ${className}`}>
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-surface text-muted shadow-1">
        {icon ?? <Inbox className="h-6 w-6" aria-hidden="true" />}
      </span>
      <p className="mt-4 text-base font-semibold text-ink">{title ?? t('common.emptyTitle')}</p>
      {body && <p className="mt-1 max-w-sm text-sm text-muted">{body}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
};

export const ErrorState: React.FC<{ title?: string; body?: string; onRetry?: () => void; className?: string }> = ({
  title,
  body,
  onRetry,
  className = '',
}) => {
  const { t } = useT();
  return (
    <div role="alert" className={`flex flex-col items-center justify-center rounded-3xl border border-line bg-surface px-6 py-10 text-center ${className}`}>
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-danger-soft text-danger">
        <AlertTriangle className="h-6 w-6" aria-hidden="true" />
      </span>
      <p className="mt-4 text-base font-semibold text-ink">{title ?? t('common.errorTitle')}</p>
      <p className="mt-1 max-w-sm text-sm text-muted">{body ?? t('common.errorBody')}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-5 inline-flex min-h-tap items-center gap-2 rounded-pill border border-line bg-surface px-5 text-sm font-semibold text-ink hover:border-accent hover:text-accent"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          {t('common.retry')}
        </button>
      )}
    </div>
  );
};

/** Full-page 403 (RoleGuard) and 404 bodies share this. */
export const StatusScreen: React.FC<{ code: 403 | 404; role?: string }> = ({ code, role }) => {
  const { t } = useT();
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center px-6 py-20 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-soft text-accent">
        {code === 403 ? <Lock className="h-7 w-7" aria-hidden="true" /> : <span className="text-lg font-semibold tabular">404</span>}
      </span>
      <h1 className="mt-5 type-h2 text-ink">{code === 403 ? t('common.forbiddenTitle') : t('common.notFoundTitle')}</h1>
      <p className="mt-2 text-muted">{code === 403 ? t('common.forbiddenBody', { role: role ?? '' }) : t('common.notFoundBody')}</p>
      <ButtonLink to="/" className="mt-6">
        {t('common.goHome')}
      </ButtonLink>
    </div>
  );
};

export const OfflineBanner: React.FC = () => {
  const { t } = useT();
  const [offline, setOffline] = React.useState(false);
  React.useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  if (!offline) return null;
  return (
    <div role="status" className="flex items-center justify-center gap-2 bg-warning-soft px-4 py-2 text-center text-sm font-medium text-warning">
      <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
      {t('common.offline')}
    </div>
  );
};
