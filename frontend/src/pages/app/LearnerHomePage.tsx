import React from 'react';
import { Link } from 'react-router';
import { Award, CalendarClock, Flame, Layers, Radio } from 'lucide-react';
import { useBadges, useContinue, useFlashcards, useGamification, useLive, usePlan } from '@/api/hooks';
import { ButtonLink } from '@/components/ui/Button';
import { CarouselControls, CarouselTrack, useCarousel } from '@/components/ui/Carousel';
import { ProgressRing } from '@/components/ui/ProgressRing';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { Skeleton } from '@/components/ui/Toast';
import { VideoCard, VideoCardSkeleton } from '@/components/ui/VideoCard';
import { useT } from '@/i18n';
import { useAppStore } from '@/stores/useAppStore';
import { RolePage, panel } from '@/components/shell/RolePage';
import { WeakTopicsCard } from './LearnerHubPages';

const ContinueRow: React.FC = () => {
  const { t } = useT();
  const q = useContinue();
  const carousel = useCarousel();
  return (
    <section aria-labelledby="home-continue">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 id="home-continue" className="type-h3 text-ink">
          {t('learner.home.continue')}
        </h2>
        <div className="flex items-center gap-2">
          <ButtonLink to="/app/continue-watching" variant="ghost" size="sm">
            {t('common.seeAll')}
          </ButtonLink>
          {!!q.data?.items.length && <CarouselControls carousel={carousel} label={t('learner.home.continue')} />}
        </div>
      </div>
      {q.isError && <ErrorState onRetry={() => q.refetch()} />}
      {q.data?.items.length === 0 && <EmptyState title={t('learner.home.continueEmpty')} action={<ButtonLink to="/app/courses">{t('learner.home.explore')}</ButtonLink>} />}
      <CarouselTrack carousel={carousel} label={t('learner.home.continue')}>
        {q.isLoading &&
          [0, 1, 2].map((i) => (
            <li key={i} className="w-[72vw] shrink-0 sm:w-[264px]">
              <VideoCardSkeleton />
            </li>
          ))}
        {q.data?.items.map((c) => (
          <li key={c.video_id} className="w-[72vw] shrink-0 snap-start sm:w-[264px] xl:w-[300px]">
            <VideoCard
              video={{
                id: c.video_id,
                title: c.title,
                durationSec: c.duration_sec,
                progressPct: c.percent ?? (c.duration_sec ? (c.position_sec / c.duration_sec) * 100 : 0),
                provider: c.provider ?? c.subject,
                href: `/app/watch/v/${c.video_id}`,
              }}
            />
          </li>
        ))}
      </CarouselTrack>
    </section>
  );
};

/** /app learner home: continue row, goal ring + streak + XP (F2), badges, weak topics (F11), revise (F5), plan (F13), live (F17). */
export const LearnerHomePage: React.FC = () => {
  const { t, lang } = useT();
  const name = useAppStore((s) => s.user?.name?.split(' ')[0] ?? '');
  const g = useGamification();
  const badges = useBadges();
  const cards = useFlashcards();
  const plan = usePlan();
  const live = useLive();
  const s = g.data?.stats;
  const nextTask = plan.data?.weekly_schedule.find((x) => !x.completed);
  const nextLive = live.data?.items.find((l) => !l.is_cancelled && new Date(l.scheduled_at).getTime() > Date.now());
  const earned = badges.data?.filter((b) => b.earned) ?? [];

  return (
    <RolePage roles={['student']} title={t('learner.home.greeting', { name: name || '👋' })}>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-6">
          <ContinueRow />
          <div className="grid gap-4 md:grid-cols-3">
            <Link to="/app/revise" className={`${panel} flex flex-col gap-2 transition-shadow hover:shadow-2`}>
              <Layers className="h-6 w-6 text-teal" aria-hidden="true" />
              <span className="font-semibold text-ink">{t('learner.home.revise')}</span>
              <span className="text-sm text-muted">{cards.data ? t('learner.home.cardsDue', { n: cards.data.due_total }) : '…'}</span>
            </Link>
            <Link to="/app/learning-path" className={`${panel} flex flex-col gap-2 transition-shadow hover:shadow-2`}>
              <CalendarClock className="h-6 w-6 text-indigo" aria-hidden="true" />
              <span className="font-semibold text-ink">{t('learner.home.planner')}</span>
              <span className="text-sm text-muted">{nextTask ? `${nextTask.day} · ${nextTask.task_title}` : plan.data ? t('learner.home.daysLeft', { n: plan.data.days_left, exam: plan.data.exam_name }) : t('learner.planner.empty')}</span>
            </Link>
            <Link to="/app/live" className={`${panel} flex flex-col gap-2 transition-shadow hover:shadow-2`}>
              <Radio className="h-6 w-6 text-accent" aria-hidden="true" />
              <span className="font-semibold text-ink">{t('learner.home.live')}</span>
              <span className="text-sm text-muted">{nextLive ? `${nextLive.title} · ${new Date(nextLive.scheduled_at).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })}` : t('learner.live.empty')}</span>
            </Link>
          </div>
        </div>

        <aside className="space-y-6" aria-label={t('learner.home.dailyGoal')}>
          <section className={panel} aria-labelledby="home-goal">
            <h2 id="home-goal" className="text-base font-semibold text-ink">
              {t('learner.home.dailyGoal')}
            </h2>
            {g.isError && <ErrorState onRetry={() => g.refetch()} />}
            {!s && !g.isError && <Skeleton className="mt-3 h-28" />}
            {s && (
              <>
                <div className="mt-3 flex items-center gap-4">
                  <ProgressRing percent={(s.today.minutes / Math.max(1, s.daily_goal_minutes)) * 100} size={96} strokeWidth={9} label={t('learner.home.dailyGoal')} tone={s.today.goal_met ? 'success' : 'accent'}>
                    <span className="text-lg font-semibold tabular text-ink">{s.today.minutes}</span>
                  </ProgressRing>
                  <div className="space-y-1 text-sm">
                    <p className="text-ink">{s.today.goal_met ? t('learner.home.goalMet') : t('learner.home.goalProgress', { done: s.today.minutes, goal: s.daily_goal_minutes })}</p>
                    <p className="flex items-center gap-1 text-muted">
                      <Flame className="h-4 w-4 text-warning" aria-hidden="true" />
                      {t('learner.home.streakDays', { n: s.current_streak })}
                    </p>
                    <p className="flex items-center gap-1 text-muted tabular">
                      <Award className="h-4 w-4 text-accent" aria-hidden="true" />
                      {s.xp} {t('learner.home.xp')}
                    </p>
                  </div>
                </div>
                <ButtonLink to="/profile" variant="ghost" size="sm" className="mt-3">
                  {t('learner.home.editGoal')}
                </ButtonLink>
              </>
            )}
          </section>
          <section className={panel} aria-labelledby="home-badges">
            <div className="flex items-center justify-between">
              <h2 id="home-badges" className="text-base font-semibold text-ink">
                {t('learner.home.badges')}
              </h2>
              <Link to="/app/reports" className="text-sm font-medium text-accent">
                {t('common.seeAll')}
              </Link>
            </div>
            {badges.isLoading && <Skeleton className="mt-3 h-16" />}
            {badges.data && earned.length === 0 && <p className="mt-2 text-sm text-muted">{t('common.emptyTitle')}</p>}
            <ul className="mt-3 flex flex-wrap gap-2">
              {earned.slice(0, 6).map((b) => (
                <li key={b.code} className="inline-flex items-center gap-1 rounded-pill bg-accent-soft px-3 py-1 text-xs font-medium text-ink">
                  <Award className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                  {lang === 'hi' && b.title_hi ? b.title_hi : b.title}
                </li>
              ))}
            </ul>
          </section>
          <WeakTopicsCard />
        </aside>
      </div>
    </RolePage>
  );
};
