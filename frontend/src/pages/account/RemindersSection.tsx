import React from 'react';
import { useReminderPrefs, useUpdateReminders } from '@/api/hooks';
import { field, panel } from '@/components/shell/RolePage';
import { ErrorState } from '@/components/ui/States';
import { Skeleton, toast } from '@/components/ui/Toast';
import { useT, type TKey } from '@/i18n';
import { fmtDate } from './ui';

export const RemindersSection: React.FC = () => {
  const { t } = useT();
  const prefs = useReminderPrefs();
  const update = useUpdateReminders();
  const save = (patch: Parameters<typeof update.mutate>[0]) =>
    update.mutate(patch, { onSuccess: () => toast(t('common.saved'), 'success'), onError: () => toast(t('common.errorTitle'), 'error') });
  const p = prefs.data;
  return (
    <section className={panel} aria-labelledby="set-reminders">
      <h2 id="set-reminders" className="text-base font-semibold text-ink">
        {t('account.settings.reminders')}
      </h2>
      {prefs.isLoading && <Skeleton className="mt-3 h-32" />}
      {prefs.isError && <ErrorState onRetry={() => prefs.refetch()} />}
      {p && (
        <div className="mt-3 space-y-4">
          <label className="flex min-h-tap items-center justify-between gap-3 text-sm text-ink">
            {t('account.settings.remindersOn')}
            <input type="checkbox" checked={p.enabled} onChange={(e) => save({ enabled: e.target.checked })} className="h-5 w-5 accent-(--ek-accent)" />
          </label>
          <fieldset disabled={!p.enabled} className="space-y-3 disabled:opacity-60">
            <legend className="text-sm text-muted">{t('account.settings.channels')}</legend>
            {(['in_app', 'whatsapp', 'email'] as const).map((c) => (
              <label key={c} className="flex min-h-tap items-center justify-between gap-3 text-sm text-ink">
                {t(`account.settings.channel.${c}` as TKey)}
                <input type="checkbox" checked={p.channels[c]} onChange={(e) => save({ channels: { ...p.channels, [c]: e.target.checked } })} className="h-5 w-5 accent-(--ek-accent)" />
              </label>
            ))}
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="text-sm font-medium text-ink">
                {t('account.settings.time')}
                <input type="time" defaultValue={p.preferred_time} onBlur={(e) => save({ preferred_time: e.target.value })} className={`${field} mt-1`} />
              </label>
              <label className="text-sm font-medium text-ink">
                {t('account.settings.quietFrom')}
                <input type="time" defaultValue={p.quiet_hours.start} onBlur={(e) => save({ quiet_hours: { ...p.quiet_hours, start: e.target.value } })} className={`${field} mt-1`} />
              </label>
              <label className="text-sm font-medium text-ink">
                {t('account.settings.quietTo')}
                <input type="time" defaultValue={p.quiet_hours.end} onBlur={(e) => save({ quiet_hours: { ...p.quiet_hours, end: e.target.value } })} className={`${field} mt-1`} />
              </label>
            </div>
          </fieldset>
          <p className="text-xs text-muted">{p.consent_at ? t('account.settings.consentGiven', { date: fmtDate(p.consent_at) }) : t('account.settings.consentNeeded')}</p>
        </div>
      )}
    </section>
  );
};
