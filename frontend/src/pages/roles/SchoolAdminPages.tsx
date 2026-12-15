import React, { useState } from 'react';
import { Activity, CheckCircle2, Clock, Download, Users } from 'lucide-react';
import { useOttUsage, useSchoolAnalytics } from '@/api/hooks';
import { courseOttUsageCsvUrl, schoolAnalyticsCsvUrl, type OttUsageRow } from '@/api/roles';
import type { SchoolAnalytics } from '@/api/types';
import { RolePage, field, panel } from '@/components/shell/RolePage';
import { BarChart } from '@/components/ui/SimpleCharts';
import { StatBlock } from '@/components/ui/StatBlock';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { ErrorState } from '@/components/ui/States';
import { Skeleton } from '@/components/ui/Toast';
import { useT } from '@/i18n';

const fmtDate = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString() : '—');
type StudentRow = SchoolAnalytics['students'][number];

const CsvLink: React.FC<{ href: string; label: string }> = ({ href, label }) => (
  <a href={href} className="inline-flex min-h-tap items-center gap-2 rounded-pill border border-line bg-surface px-4 text-sm font-medium text-ink hover:border-accent">
    <Download className="h-4 w-4 text-accent" aria-hidden="true" />
    {label}
  </a>
);

/** /school-admin: totals, class breakdown, student table (sortable, CSV). */
export const SchoolAdminDashboard: React.FC = () => {
  const { t } = useT();
  const q = useSchoolAnalytics();
  const a = q.data;
  const columns: Column<StudentRow>[] = [
    { key: 'name', header: t('common.name'), value: (r) => r.name, sortable: true },
    { key: 'class', header: t('learner.courses.class'), value: (r) => r.class_name, sortable: true },
    { key: 'minutes', header: t('common.minutes'), value: (r) => r.minutes, numeric: true, sortable: true },
    { key: 'videos', header: t('roles.parent.videos'), value: (r) => r.videos_completed, numeric: true, sortable: true },
    { key: 'last', header: t('roles.school.lastActive'), value: (r) => r.last_active ?? '', render: (r) => fmtDate(r.last_active), sortable: true },
  ];
  return (
    <RolePage roles={['schoolAdmin']} title={t('roles.school.title')} actions={<CsvLink href={schoolAnalyticsCsvUrl} label={t('roles.school.serverCsv')} />}>
      {q.isError && <ErrorState onRetry={() => q.refetch()} />}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {a ? (
          <>
            <StatBlock label={t('roles.school.students')} value={a.totals.students.toLocaleString()} icon={<Users className="h-5 w-5" />} />
            <StatBlock label={t('roles.school.active')} value={a.totals.active_students.toLocaleString()} tone="success" icon={<Activity className="h-5 w-5" />} />
            <StatBlock label={t('roles.school.watchMinutes')} value={a.totals.watch_minutes.toLocaleString()} tone="teal" icon={<Clock className="h-5 w-5" />} />
            <StatBlock label={t('roles.parent.videos')} value={a.totals.videos_completed.toLocaleString()} tone="indigo" icon={<CheckCircle2 className="h-5 w-5" />} />
          </>
        ) : (
          [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24" />)
        )}
      </div>
      {a && (
        <>
          <section className={`${panel} mt-6`} aria-labelledby="sa-class">
            <h2 id="sa-class" className="mb-3 text-base font-semibold text-ink">
              {t('roles.school.byClass')}
            </h2>
            <BarChart
              caption={t('roles.school.byClass')}
              labels={a.by_class.map((c) => c.class_name)}
              series={[
                { label: t('roles.school.students'), values: a.by_class.map((c) => c.students) },
                { label: t('roles.school.active'), values: a.by_class.map((c) => c.active) },
              ]}
            />
          </section>
          <div className="mt-6">
            <DataTable caption={t('roles.school.studentTable')} rows={a.students} columns={columns} rowKey={(r) => r.id} csvName="school-students.csv" />
          </div>
        </>
      )}
    </RolePage>
  );
};

/** /school-admin/reports: old SchoolOttUsageReports (date range + class filter, CSV). */
export const SchoolAdminReports: React.FC = () => {
  const { t } = useT();
  const [filters, setFilters] = useState({ from: '', to: '', className: '' });
  const [applied, setApplied] = useState(filters);
  const q = useOttUsage({ from: applied.from || undefined, to: applied.to || undefined, className: applied.className || undefined });
  const columns: Column<OttUsageRow>[] = [
    { key: 'name', header: t('common.name'), value: (r) => r.name ?? r.userId ?? '', sortable: true },
    { key: 'class', header: t('learner.courses.class'), value: (r) => r.className ?? '', sortable: true },
    { key: 'minutes', header: t('common.minutes'), value: (r) => Math.round((r.totalWatchSeconds ?? 0) / 60), numeric: true, sortable: true },
    { key: 'videos', header: t('roles.school.videosWatched'), value: (r) => r.videosWatched ?? 0, numeric: true, sortable: true },
    { key: 'last', header: t('roles.school.lastActive'), value: (r) => r.lastWatchedAt ?? '', render: (r) => fmtDate(r.lastWatchedAt), sortable: true },
  ];
  return (
    <RolePage roles={['schoolAdmin']} title={t('roles.school.reports')} actions={<CsvLink href={courseOttUsageCsvUrl} label={t('roles.school.courseCsv')} />}>
      <form
        className={`${panel} mb-6 grid gap-3 sm:grid-cols-4 sm:items-end`}
        onSubmit={(e) => {
          e.preventDefault();
          setApplied(filters);
        }}
      >
        <label className="text-sm font-medium text-ink">
          {t('roles.school.from')}
          <input type="date" value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value })} className={`${field} mt-1`} />
        </label>
        <label className="text-sm font-medium text-ink">
          {t('roles.school.to')}
          <input type="date" value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value })} className={`${field} mt-1`} />
        </label>
        <label className="text-sm font-medium text-ink">
          {t('learner.courses.class')}
          <input value={filters.className} placeholder="Class 8" onChange={(e) => setFilters({ ...filters, className: e.target.value })} className={`${field} mt-1`} />
        </label>
        <button type="submit" className="min-h-tap rounded-pill bg-accent px-5 text-sm font-semibold text-on-accent hover:bg-accent-hover">
          {t('common.filter')}
        </button>
      </form>
      {q.isLoading && <Skeleton className="h-64" />}
      {q.isError && <ErrorState onRetry={() => q.refetch()} />}
      {q.data && <DataTable caption={t('roles.school.usage')} rows={q.data} columns={columns} rowKey={(r) => String(r.userId ?? r.name)} csvName="ott-usage.csv" />}
    </RolePage>
  );
};
