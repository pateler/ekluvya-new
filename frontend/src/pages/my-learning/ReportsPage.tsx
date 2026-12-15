/**
 * My Learning: Reports (/reports, and /app/reports for old links). One lazy chunk. Contract: MY-LEARNING-API.md §7.
 * Keeps every feature of the old /app/reports page: XP, streak, today's minutes against the goal, questions answered
 * (GET /api/gamification/me), badges (GET /api/gamification/badges) and the weak topics (GET /api/weak-topics/me, shown
 * as "Needs revision", still linking to /app/topic/:topic). A single test's report stays at /app/reports/:id and
 * /report/:id. New: the week vs. last week, tests with a score trend, subject completion, strengths and the digest.
 */
import React, { useMemo } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Award, BookOpenCheck, CalendarCheck, ClipboardCheck, Clock, Flame, Sparkles, Target, TrendingUp, Trophy } from 'lucide-react';
import { useGamification, useWeakTopics } from '@/api/hooks';
import { getMlBadges, getReportSummary, type ReportSummary } from '@/api/myLearning';
import { ButtonLink } from '@/components/ui/Button';
import { BarChart, LineChart, ProgressStat, StatDelta } from '@/components/ui/KitCharts';
import { ProgressBar } from '@/components/ui/ProgressRing';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { Skeleton } from '@/components/ui/Toast';
import { useMl } from '@/i18n/myLearning';
import { CARD, MyLearningLayout, SectionHeader, StatusChip } from '@/components/my-learning/MlKit';
import './moreStrings';

const TICKS = [0, 25, 50, 75, 100];

const Delta: React.FC<{ value: number | null; text: (n: string) => string }> = ({ value, text }) => {
  const { t } = useMl();
  if (value === null) return <p className="text-xs text-muted">{t('r.noLast')}</p>;
  if (value === 0) return <StatDelta value={0} text={t('r.same')} />;
  return <StatDelta value={value} text={t('r.vsLast', { n: `${value > 0 ? '+' : '−'}${text(String(Math.abs(value)))}` })} />;
};

const WeekSection: React.FC<{ w: ReportSummary['week'] }> = ({ w }) => {
  const { t, num, dur, date } = useMl();
  const days = (n: number) => (n === 1 ? t('b.day') : t('b.days', { n: num(n) }));
  return (
    <section aria-labelledby="r-week">
      <SectionHeader id="r-week" title={t('r.week')} meta={t('r.weekRange', { start: date(w.start), end: date(w.end) })} />
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <ProgressStat icon={<Clock className="h-5 w-5" />} value={dur(w.studyMinutes)} label={t('r.studyTime')} delta={<Delta value={w.deltas.studyMinutes} text={(n) => dur(Number(n))} />} />
        <ProgressStat icon={<BookOpenCheck className="h-5 w-5" />} value={num(w.videosCompleted)} label={t('r.videos')} delta={<Delta value={w.deltas.videosCompleted} text={(n) => num(Number(n))} />} />
        <ProgressStat icon={<CalendarCheck className="h-5 w-5" />} value={`${num(w.activeDays)}/7`} label={t('r.activeDays')} />
        <ProgressStat icon={<Flame className="h-5 w-5" />} value={days(w.currentStreak)} label={t('r.streak')} />
      </div>
    </section>
  );
};

/** The old page's stat row (XP, streak, today against the goal, questions answered), from /api/gamification/me. */
const TodaySection: React.FC = () => {
  const { t, num } = useMl();
  const g = useGamification();
  const s = g.data?.stats;
  return (
    <section aria-labelledby="r-today">
      <SectionHeader id="r-today" title={t('r.today')} />
      {g.isError ? (
        <ErrorState body={t('ml.loadError')} onRetry={() => g.refetch()} />
      ) : !s ? (
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-3">
          <ProgressStat icon={<Award className="h-5 w-5" />} value={num(s.xp)} label={t('r.xp')} />
          <ProgressStat
            icon={<Target className="h-5 w-5" />}
            value={t('r.minutesOf', { n: num(s.today.minutes), goal: num(s.daily_goal_minutes) })}
            label={t('r.goalToday')}
            delta={<ProgressBar percent={(s.today.minutes / Math.max(1, s.daily_goal_minutes)) * 100} label={t('r.goalToday')} className="mt-1" />}
          />
          <ProgressStat icon={<ClipboardCheck className="h-5 w-5" />} value={num(s.today.checks_answered)} label={t('r.checks')} className="col-span-2 xl:col-span-1" />
        </div>
      )}
    </section>
  );
};

const TestsSection: React.FC<{ exams: ReportSummary['exams'] }> = ({ exams }) => {
  const { t, num, date } = useMl();
  const items = exams.items;
  if (!items.length) {
    return (
      <section aria-labelledby="r-tests">
        <SectionHeader id="r-tests" title={t('r.tests')} />
        <EmptyState icon={<ClipboardCheck className="h-6 w-6" aria-hidden="true" />} title={t('r.testsEmpty')} body={t('r.testsEmptyBody')} action={<ButtonLink to="/quiz">{t('r.takeTest')}</ButtonLink>} />
      </section>
    );
  }
  const avg = Math.round(items.reduce((n, e) => n + e.percent, 0) / items.length);
  const best = Math.max(...items.map((e) => e.percent));
  const oldestFirst = [...items].reverse();
  const pct = (n: number) => `${num(n)}%`;
  return (
    <section aria-labelledby="r-tests" className="space-y-4">
      <SectionHeader
        id="r-tests"
        title={t('r.tests')}
        meta={exams.total > items.length ? t('r.showingTests', { n: num(items.length), total: num(exams.total) }) : undefined}
      />
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <ProgressStat icon={<ClipboardCheck className="h-5 w-5" />} value={num(exams.total)} label={t('r.taken')} />
        <ProgressStat icon={<TrendingUp className="h-5 w-5" />} value={pct(avg)} label={t('r.average')} />
        <ProgressStat icon={<Trophy className="h-5 w-5" />} value={pct(best)} label={t('r.best')} />
        <ProgressStat icon={<Sparkles className="h-5 w-5" />} value={pct(items[0].percent)} label={t('r.latest')} />
      </div>
      <div className={CARD}>
        <h3 className="text-base font-semibold text-ink">{t('r.trend')}</h3>
        <LineChart
          label={t('r.trend')}
          ticks={TICKS}
          caption={t('r.trendCaption')}
          emptyLabel={t('r.noScore')}
          points={oldestFirst.map((e) => ({ label: e.takenAt ? date(e.takenAt) : '', value: e.percent }))}
        />
      </div>
      <div className={`${CARD} !p-0`}>
        {/* Table from md up; stacked rows on phones. */}
        <table className="hidden w-full text-left text-sm md:table">
          <caption className="sr-only">{t('r.tests')}</caption>
          <thead className="text-xs uppercase tracking-wider text-muted">
            <tr className="border-b border-line">
              <th scope="col" className="px-5 py-3 font-semibold">{t('r.date')}</th>
              <th scope="col" className="px-5 py-3 font-semibold">{t('r.test')}</th>
              <th scope="col" className="px-5 py-3 font-semibold">{t('r.subject')}</th>
              <th scope="col" className="px-5 py-3 text-right font-semibold">{t('r.score')}</th>
              <th scope="col" className="px-5 py-3 text-right font-semibold">{t('r.percent')}</th>
              <th scope="col" className="px-5 py-3"><span className="sr-only">{t('r.open')}</span></th>
            </tr>
          </thead>
          <tbody>
            {items.map((e) => (
              <tr key={e.id} className="border-b border-line last:border-0">
                <td className="px-5 py-3 tabular text-muted">{e.takenAt ? date(e.takenAt, { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}</td>
                <td className="px-5 py-3 font-medium text-ink">{e.chapter ?? e.title}</td>
                <td className="px-5 py-3 text-muted">{e.subject ?? '—'}</td>
                <td className="px-5 py-3 text-right tabular text-ink">{`${num(e.score)}/${num(e.total)}`}</td>
                <td className="px-5 py-3 text-right font-semibold tabular text-ink">{pct(e.percent)}</td>
                <td className="px-5 py-2 text-right">
                  <Link to={e.reportPath} className="inline-flex min-h-tap items-center px-2 font-semibold text-accent hover:underline" aria-label={t('r.openTest', { title: e.title, date: e.takenAt ? date(e.takenAt) : '' })}>
                    {t('r.open')}
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <ul className="divide-y divide-line md:hidden">
          {items.map((e) => (
            <li key={e.id}>
              <Link to={e.reportPath} className="flex min-h-tap items-center gap-3 px-4 py-3" aria-label={t('r.openTest', { title: e.title, date: e.takenAt ? date(e.takenAt) : '' })}>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium text-ink">{e.chapter ?? e.title}</span>
                  <span className="block text-xs text-muted">{[e.takenAt ? date(e.takenAt) : null, e.subject, `${num(e.score)}/${num(e.total)}`].filter(Boolean).join(' · ')}</span>
                </span>
                <span className="font-semibold tabular text-ink">{pct(e.percent)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
};

const TopicList: React.FC<{ id: string; title: string; empty: string; items: { topic: string; label?: string; subject: string | null; mastery: number }[]; tone: 'success' | 'warning' }> = ({ id, title, empty, items, tone }) => {
  const { t, num } = useMl();
  return (
    <section aria-labelledby={id} className={CARD}>
      <SectionHeader id={id} title={title} />
      {items.length ? (
        <ul className="space-y-3">
          {items.map((x) => (
            <li key={x.topic}>
              <div className="flex items-center gap-2 text-sm">
                <Link to={`/app/topic/${encodeURIComponent(x.topic)}`} className="min-w-0 flex-1 font-medium text-ink hover:text-accent">
                  {x.label ?? x.topic}
                  {x.subject && <span className="ml-1 font-normal text-muted">· {x.subject}</span>}
                </Link>
                <StatusChip tone={tone} text={t('r.mastery', { n: num(Math.round(x.mastery * 100)) })} />
              </div>
              <ProgressBar percent={x.mastery * 100} label={x.label ?? x.topic} tone={tone === 'success' ? 'success' : 'accent'} className="mt-1" />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">{empty}</p>
      )}
    </section>
  );
};

const BadgeStrip: React.FC = () => {
  const { t, num, lang } = useMl();
  const q = useQuery({ queryKey: ['ml-badges'], queryFn: getMlBadges });
  const earned = useMemo(() => (q.data ?? []).filter((b) => b.earned), [q.data]);
  return (
    <section aria-labelledby="r-badges" className={CARD}>
      <SectionHeader
        id="r-badges"
        title={t('r.badges')}
        meta={q.data ? t('r.badgesEarned', { earned: num(earned.length), total: num(q.data.length) }) : undefined}
        actions={
          <Link to="/my-learning/badges" className="inline-flex min-h-tap items-center px-2 text-sm font-semibold text-accent hover:underline">
            {t('r.allBadges')}
          </Link>
        }
      />
      {q.isError ? (
        <ErrorState body={t('ml.loadError')} onRetry={() => q.refetch()} />
      ) : !q.data ? (
        <Skeleton className="h-16 w-full" />
      ) : (
        <ul className="flex flex-wrap gap-2">
          {earned.slice(0, 12).map((b) => (
            <li key={b.code}>
              <StatusChip tone="success" icon={<Award />} text={lang === 'hi' && b.title_hi ? b.title_hi : b.title} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

export const MlReportsPage: React.FC = () => {
  const { t, lang, num, date } = useMl();
  const q = useQuery({ queryKey: ['ml-reports', lang], queryFn: () => getReportSummary(lang) });
  const r = q.data;
  // The old page's weak-topics call is kept (GET /api/weak-topics/me); the summary's list is the fallback.
  const weak = useWeakTopics();
  const revise = weak.data ? weak.data.items.map((w) => ({ topic: w.topic, label: w.label, subject: w.subject || null, mastery: w.mastery })) : (r?.needsRevision ?? []);
  return (
    <MyLearningLayout title={t('r.title')} subtitle={t('r.subtitle')}>
      {q.isError ? (
        <ErrorState body={t('ml.loadError')} onRetry={() => q.refetch()} />
      ) : !r ? (
        <div className="space-y-4">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : (
        <>
          {r.digest && (
            <section aria-labelledby="r-digest" className={`${CARD} flex items-start gap-4`}>
              <span aria-hidden="true" className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent">
                <Sparkles className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 id="r-digest" className="text-base font-semibold text-ink">
                    {t('r.digest')}
                  </h2>
                  {r.digest.aiGenerated && <StatusChip tone="accent" text={t('r.ai')} />}
                </div>
                <p className="mt-1 text-sm text-ink">{r.digest.summary}</p>
                <p className="mt-1 text-xs text-muted">{t('r.digestOn', { date: date(r.digest.generatedAt) })}</p>
              </div>
            </section>
          )}
          <WeekSection w={r.week} />
          <TodaySection />
          <TestsSection exams={r.exams} />
          <section aria-labelledby="r-subjects" className={CARD}>
            <SectionHeader id="r-subjects" title={t('r.subjects')} />
            {r.subjects.length ? (
              <BarChart
                caption={t('r.subjectsCaption')}
                ticks={TICKS}
                zeroLabel="0%"
                data={r.subjects.map((s) => ({ label: s.subjectTitle, value: s.percent, text: `${num(s.percent)}%` }))}
              />
            ) : (
              <p className="text-sm text-muted">{t('r.subjectsEmpty')}</p>
            )}
          </section>
          <div className="grid gap-6 lg:grid-cols-2">
            <TopicList id="r-strengths" title={t('r.strengths')} empty={t('r.strengthsEmpty')} items={r.strengths} tone="success" />
            <TopicList id="r-revise" title={t('r.revise')} empty={t('r.reviseEmpty')} items={revise} tone="warning" />
          </div>
          <BadgeStrip />
        </>
      )}
    </MyLearningLayout>
  );
};
