import React, { useMemo, useState } from 'react';
import { Helmet } from 'react-helmet-async';
import { Link, useParams, useSearchParams } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Award,
  BookOpen,
  CalendarClock,
  ClipboardCheck,
  Copy,
  Flame,
  Layers,
  MessageCircleQuestion,
  PlayCircle,
  Radar,
  Search as SearchIcon,
  Swords,
  Target,
  Trophy,
  Users,
  Video,
} from 'lucide-react';
import {
  useBadges,
  useBookmarks,
  useContinue,
  useDoubts,
  useDuels,
  useFlashcards,
  useGamification,
  useGroups,
  useLeaderboard,
  useLive,
  useLiveRegistration,
  useNotes,
  usePlan,
  useSearch,
  useWeakTopics,
} from '@/api/hooks';
import { createGroup, generatePlan, joinGroup, leaveGroup, reviewFlashcard, setLeaderboardOptIn, toggleTask } from '@/api/learner';
import type { Bookmark, SearchHit } from '@/api/types';
import { RoleGuard } from '@/auth/RoleGuard';
import { AppShell } from '@/layouts/AppShell';
import { DoubtItem, DoubtsPanel } from '@/components/learner/LearnerWidgets';
import { Badge } from '@/components/ui/Badge';
import { Button, ButtonLink } from '@/components/ui/Button';
import { ProgressBar, ProgressRing } from '@/components/ui/ProgressRing';
import { BarChart } from '@/components/ui/SimpleCharts';
import { StatBlock } from '@/components/ui/StatBlock';
import { EmptyState, ErrorState, StatusScreen } from '@/components/ui/States';
import { Pills, Tabs } from '@/components/ui/Tabs';
import { Skeleton, toast } from '@/components/ui/Toast';
import { formatDuration, VideoCard, VideoCardSkeleton } from '@/components/ui/VideoCard';
import { useT, type TKey } from '@/i18n';

const field = 'min-h-tap w-full rounded-2xl border border-line bg-canvas px-4 text-sm text-ink placeholder:text-muted';
const card = 'rounded-3xl border border-line bg-surface p-5 shadow-1';

/** Learner page frame: role guard, shell, noindex head, single h1. */
const LearnerPage: React.FC<{ title: string; eyebrow?: string; actions?: React.ReactNode; children: React.ReactNode }> = ({ title, eyebrow, actions, children }) => (
  <RoleGuard roles={['student']}>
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
  </RoleGuard>
);

const Grid: React.FC<{ children: React.ReactNode }> = ({ children }) => <ul className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">{children}</ul>;
const GridSkeleton = () => (
  <Grid>
    {[0, 1, 2, 3].map((i) => (
      <li key={i}>
        <VideoCardSkeleton />
      </li>
    ))}
  </Grid>
);

// ---------- F1 continue watching ----------
export const ContinueWatchingPage: React.FC = () => {
  const { t } = useT();
  const q = useContinue();
  return (
    <LearnerPage title={t('learner.continue.title')}>
      {q.isLoading && <GridSkeleton />}
      {q.isError && <ErrorState onRetry={() => q.refetch()} />}
      {q.data?.items.length === 0 && <EmptyState title={t('learner.home.continueEmpty')} action={<ButtonLink to="/app/courses">{t('shell.nav.courses')}</ButtonLink>} />}
      <Grid>
        {q.data?.items.map((c) => (
          <li key={c.video_id}>
            <VideoCard
              video={{
                id: c.video_id,
                title: c.title,
                durationSec: c.duration_sec,
                progressPct: c.percent ?? (c.duration_sec ? (c.position_sec / c.duration_sec) * 100 : 0),
                provider: [c.subject, c.chapter_title].filter(Boolean).join(' · '),
                href: `/app/watch/v/${c.video_id}`,
              }}
            />
          </li>
        ))}
      </Grid>
    </LearnerPage>
  );
};

// ---------- F7 saved ----------
export const SavedPage: React.FC = () => {
  const { t } = useT();
  const [kind, setKind] = useState<Bookmark['kind']>('video');
  const q = useBookmarks(kind);
  const items = q.data?.items ?? [];
  return (
    <LearnerPage title={t('learner.saved.title')}>
      <Tabs<Bookmark['kind']>
        idPrefix="saved"
        variant="segment"
        label={t('learner.saved.title')}
        value={kind}
        onChange={setKind}
        items={[
          { id: 'video', label: t('learner.saved.videos') },
          { id: 'chapter', label: t('learner.saved.chapters') },
          { id: 'note', label: t('learner.saved.notes') },
        ]}
      />
      <div role="tabpanel" id={`saved-panel-${kind}`} aria-labelledby={`saved-${kind}`} className="mt-6">
        {q.isLoading && <GridSkeleton />}
        {q.isError && <ErrorState onRetry={() => q.refetch()} />}
        {q.data && items.length === 0 && <EmptyState title={t('learner.saved.empty')} action={<ButtonLink to="/app/courses">{t('shell.nav.courses')}</ButtonLink>} />}
        {kind === 'video' ? (
          <Grid>
            {items.map((b) => (
              <li key={b.id}>
                <VideoCard video={{ id: b.video_id ?? b.id, title: b.title ?? '', durationSec: 0, href: `/app/watch/v/${b.video_id}` }} />
              </li>
            ))}
          </Grid>
        ) : (
          <ul className="divide-y divide-line overflow-hidden rounded-3xl border border-line bg-surface">
            {items.map((b) => (
              <li key={b.id}>
                <Link
                  to={kind === 'chapter' ? `/home/courses?chapter=${b.chapter_id}` : '/app/notes'}
                  className="flex min-h-tap items-center gap-3 px-5 py-4 text-sm text-ink hover:bg-surface-2"
                >
                  {kind === 'chapter' ? <BookOpen className="h-5 w-5 text-accent" aria-hidden="true" /> : <Layers className="h-5 w-5 text-accent" aria-hidden="true" />}
                  <span className="flex-1 font-medium">{b.title ?? b.slug}</span>
                  <span className="text-xs text-muted">{new Date(b.created_at).toLocaleDateString()}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </LearnerPage>
  );
};

// ---------- F6 notes ----------
export const NotesPage: React.FC = () => {
  const { t } = useT();
  const q = useNotes();
  const [filter, setFilter] = useState('');
  const groups = useMemo(() => {
    const map = new Map<string, NonNullable<typeof q.data>['items']>();
    for (const n of q.data?.items ?? []) {
      if (filter && !n.content.toLowerCase().includes(filter.toLowerCase())) continue;
      map.set(n.video_id, [...(map.get(n.video_id) ?? []), n]);
    }
    return [...map.entries()];
  }, [q.data, filter]);
  return (
    <LearnerPage
      title={t('learner.notes.title')}
      actions={
        <label className="relative w-full sm:w-72">
          <span className="sr-only">{t('common.search')}</span>
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden="true" />
          <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={t('common.search')} className={`${field} pl-9`} />
        </label>
      }
    >
      {q.isLoading && <Skeleton className="h-40 w-full" />}
      {q.isError && <ErrorState onRetry={() => q.refetch()} />}
      {q.data && groups.length === 0 && <EmptyState title={t('learner.notes.empty')} />}
      <div className="grid gap-5 lg:grid-cols-2">
        {groups.map(([videoId, notes]) => (
          <section key={videoId} className={card} aria-label={videoId}>
            <Link to={`/app/watch/v/${videoId}`} className="inline-flex min-h-tap items-center gap-2 text-sm font-semibold text-accent">
              <PlayCircle className="h-4 w-4" aria-hidden="true" />
              {t('learner.notes.openVideo')}
            </Link>
            <ul className="mt-2 space-y-2">
              {notes!.map((n) => (
                <li key={n.id} className="flex gap-3 text-sm">
                  <span className="shrink-0 rounded-pill bg-accent-soft px-2.5 py-1 text-xs font-semibold text-accent tabular">{formatDuration(n.timestamp_sec)}</span>
                  <p className="whitespace-pre-line text-ink">{n.content}</p>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </LearnerPage>
  );
};

// ---------- F8 doubts ----------
export const DoubtsPage: React.FC = () => {
  const { t } = useT();
  const [params] = useSearchParams();
  const chapter = params.get('chapter') ?? undefined;
  return (
    <LearnerPage title={t('learner.doubts.title')} eyebrow={chapter ? t('learner.doubts.forChapter') : undefined}>
      <div className="max-w-3xl">
        <DoubtsPanel chapterId={chapter} />
        {!chapter && <p className="mt-4 text-sm text-muted">{t('learner.doubts.pickChapter')}</p>}
      </div>
    </LearnerPage>
  );
};

// ---------- community (old /community): top doubts + leaderboard ----------
export const CommunityPage: React.FC = () => {
  const { t } = useT();
  const doubts = useDoubts({});
  const board = useLeaderboard();
  const top = [...(doubts.data?.items ?? [])].sort((a, b) => b.upvote_count - a.upvote_count).slice(0, 10);
  return (
    <LearnerPage title={t('learner.community.title')} actions={<ButtonLink to="/app/social" variant="outline">{t('learner.social.title')}</ButtonLink>}>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <section aria-labelledby="community-doubts">
          <h2 id="community-doubts" className="type-h3 mb-3 text-ink">
            {t('learner.community.topDoubts')}
          </h2>
          {doubts.isLoading && <Skeleton className="h-40 w-full" />}
          {doubts.isError && <ErrorState onRetry={() => doubts.refetch()} />}
          {doubts.data && top.length === 0 && <EmptyState title={t('learner.doubt.empty')} />}
          <div className="space-y-3">
            {top.map((d) => (
              <DoubtItem key={d.id} doubt={d} />
            ))}
          </div>
        </section>
        <LeaderboardCard rows={board.data?.items} loading={board.isLoading} />
      </div>
    </LearnerPage>
  );
};

const LeaderboardCard: React.FC<{ rows?: { rank: number; name: string; xp: number; is_me?: boolean }[]; loading: boolean }> = ({ rows, loading }) => {
  const { t } = useT();
  return (
    <section className={card} aria-labelledby="lb-title">
      <h2 id="lb-title" className="flex items-center gap-2 text-base font-semibold text-ink">
        <Trophy className="h-5 w-5 text-warning" aria-hidden="true" />
        {t('learner.social.leaderboard')}
      </h2>
      {loading && <Skeleton className="mt-3 h-40 w-full" />}
      <ol className="mt-3 space-y-1">
        {rows?.map((r) => (
          <li key={r.rank} className={`flex min-h-tap items-center gap-3 rounded-xl px-3 text-sm ${r.is_me ? 'bg-accent-soft font-semibold text-ink' : 'text-ink'}`}>
            <span className="w-6 text-muted tabular">{r.rank}</span>
            <span className="flex-1 truncate">{r.name}</span>
            <span className="tabular text-muted">{r.xp} XP</span>
          </li>
        ))}
      </ol>
    </section>
  );
};

// ---------- F9 social: groups, duels, leaderboard ----------
export const SocialPage: React.FC = () => {
  const { t } = useT();
  const qc = useQueryClient();
  const groups = useGroups();
  const duels = useDuels();
  const board = useLeaderboard();
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [optIn, setOptIn] = useState(true);
  const refresh = () => qc.invalidateQueries({ queryKey: ['groups'] });
  const onErr = () => toast(t('common.errorTitle'), 'error');
  const create = useMutation({ mutationFn: () => createGroup(name.trim()), onSuccess: () => (setName(''), refresh()), onError: onErr });
  const join = useMutation({ mutationFn: () => joinGroup(code.trim().toUpperCase()), onSuccess: () => (setCode(''), refresh()), onError: onErr });
  const leave = useMutation({ mutationFn: leaveGroup, onSuccess: refresh });
  const opt = useMutation({ mutationFn: setLeaderboardOptIn, onSuccess: (r) => setOptIn(r.opt_in) });

  return (
    <LearnerPage title={t('learner.social.title')}>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-6">
          <section className={card} aria-labelledby="groups-title">
            <h2 id="groups-title" className="flex items-center gap-2 text-base font-semibold text-ink">
              <Users className="h-5 w-5 text-indigo" aria-hidden="true" />
              {t('learner.social.groups')}
            </h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <form className="flex gap-2" onSubmit={(e) => (e.preventDefault(), name.trim().length >= 2 && create.mutate())}>
                <label htmlFor="group-name" className="sr-only">
                  {t('learner.social.groupName')}
                </label>
                <input id="group-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder={t('learner.social.groupName')} className={field} />
                <Button type="submit" size="sm" isLoading={create.isPending} disabled={name.trim().length < 2}>
                  {t('learner.social.create')}
                </Button>
              </form>
              <form className="flex gap-2" onSubmit={(e) => (e.preventDefault(), code.trim() && join.mutate())}>
                <label htmlFor="group-code" className="sr-only">
                  {t('learner.social.code')}
                </label>
                <input id="group-code" value={code} maxLength={12} onChange={(e) => setCode(e.target.value)} placeholder={t('learner.social.code')} className={`${field} uppercase`} />
                <Button type="submit" size="sm" variant="outline" isLoading={join.isPending} disabled={!code.trim()}>
                  {t('learner.social.join')}
                </Button>
              </form>
            </div>
            {groups.isLoading && <Skeleton className="mt-4 h-20 w-full" />}
            {groups.isError && <ErrorState onRetry={() => groups.refetch()} />}
            {groups.data?.items.length === 0 && <EmptyState className="mt-4" title={t('learner.social.noGroups')} />}
            <ul className="mt-4 divide-y divide-line">
              {groups.data?.items.map((g) => (
                <li key={g.id} className="flex flex-wrap items-center gap-3 py-3">
                  <span className="flex-1 font-medium text-ink">{g.name}</span>
                  <span className="text-xs text-muted">{t('learner.social.members', { n: g.member_count })}</span>
                  <button
                    type="button"
                    onClick={() => navigator.clipboard?.writeText(g.invite_code).then(() => toast(t('common.copied'), 'success'))}
                    className="inline-flex min-h-tap items-center gap-1 rounded-pill bg-surface-2 px-3 text-xs font-semibold text-ink tabular"
                    aria-label={`${t('common.copy')} ${g.invite_code}`}
                  >
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    {g.invite_code}
                  </button>
                  <Button size="sm" variant="ghost" onClick={() => leave.mutate(g.id)}>
                    {t('learner.social.leave')}
                  </Button>
                </li>
              ))}
            </ul>
          </section>
          <section className={card} aria-labelledby="duels-title">
            <h2 id="duels-title" className="flex items-center gap-2 text-base font-semibold text-ink">
              <Swords className="h-5 w-5 text-accent" aria-hidden="true" />
              {t('learner.social.duels')}
            </h2>
            {duels.isLoading && <Skeleton className="mt-3 h-16 w-full" />}
            {duels.data?.items.length === 0 && <EmptyState className="mt-4" title={t('learner.social.noDuels')} />}
            <ul className="mt-3 space-y-2">
              {duels.data?.items.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-surface-2 px-4 py-3 text-sm">
                  <span className="flex-1 text-ink">
                    {t('learner.social.vs', { name: d.opponent_name })} · <span className="text-muted">{d.chapter_slug}</span>
                  </span>
                  {d.status === 'completed' ? (
                    <span className="font-semibold tabular text-ink">
                      {d.my_score} – {d.opponent_score}
                    </span>
                  ) : (
                    <Badge tone={d.status === 'active' ? 'success' : 'warning'}>{t(`learner.social.duel.${d.status}` as TKey)}</Badge>
                  )}
                </li>
              ))}
            </ul>
          </section>
        </div>
        <div className="space-y-4">
          <label className="flex min-h-tap items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 text-sm text-ink">
            {t('learner.social.optIn')}
            <input type="checkbox" checked={optIn} onChange={(e) => opt.mutate(e.target.checked)} className="h-5 w-5 accent-(--ek-accent)" />
          </label>
          <LeaderboardCard rows={board.data?.items} loading={board.isLoading} />
        </div>
      </div>
    </LearnerPage>
  );
};

// ---------- F5 flashcards + F11 weak topics ----------
const GRADES: { grade: number; key: TKey; tone: string }[] = [
  { grade: 1, key: 'learner.revise.again', tone: 'border-danger text-danger' },
  { grade: 3, key: 'learner.revise.hard', tone: 'border-warning text-warning' },
  { grade: 4, key: 'learner.revise.good', tone: 'border-success text-success' },
  { grade: 5, key: 'learner.revise.easy', tone: 'border-indigo text-indigo' },
];

export const WeakTopicsCard: React.FC = () => {
  const { t } = useT();
  const q = useWeakTopics();
  return (
    <section className={card} aria-labelledby="weak-title">
      <h2 id="weak-title" className="flex items-center gap-2 text-base font-semibold text-ink">
        <Radar className="h-5 w-5 text-accent" aria-hidden="true" />
        {t('learner.home.weak')}
      </h2>
      {q.isLoading && <Skeleton className="mt-3 h-24 w-full" />}
      {q.isError && <ErrorState onRetry={() => q.refetch()} />}
      {q.data?.items.length === 0 && <p className="mt-3 text-sm text-muted">{t('learner.home.weakEmpty')}</p>}
      <ul className="mt-3 space-y-3">
        {q.data?.items.map((w) => (
          <li key={w.topic}>
            <div className="flex items-center justify-between gap-2 text-sm">
              <Link to={`/app/topic/${encodeURIComponent(w.topic)}`} className="font-medium text-ink hover:text-accent">
                {w.label}
              </Link>
              <span className="text-xs text-muted tabular">{Math.round(w.mastery * 100)}%</span>
            </div>
            <ProgressBar percent={w.mastery * 100} label={w.label} className="mt-1" />
          </li>
        ))}
      </ul>
    </section>
  );
};

export const RevisePage: React.FC = () => {
  const { t } = useT();
  const qc = useQueryClient();
  const q = useFlashcards();
  const [idx, setIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const review = useMutation({
    mutationFn: ({ id, grade }: { id: string; grade: number }) => reviewFlashcard(id, grade),
    onSuccess: () => {
      setFlipped(false);
      setIdx((i) => i + 1);
    },
    onError: () => toast(t('common.errorTitle'), 'error'),
  });
  const cards = q.data?.cards ?? [];
  const current = cards[idx];
  return (
    <LearnerPage title={t('learner.revise.title')} actions={<ButtonLink to="/my-learning/planner" variant="outline">{t('learner.planner.title')}</ButtonLink>}>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <section aria-labelledby="fc-title" className={card}>
          <div className="flex items-center justify-between gap-2">
            <h2 id="fc-title" className="text-base font-semibold text-ink">
              {t('learner.revise.due', { n: Math.max(0, cards.length - idx) })}
            </h2>
            {q.data && <span className="text-xs text-muted tabular">{t('learner.revise.deck', { n: q.data.deck_total })}</span>}
          </div>
          {q.isLoading && <Skeleton className="mt-4 h-56 w-full" />}
          {q.isError && <ErrorState onRetry={() => q.refetch()} />}
          {q.data && !current && (
            <EmptyState
              className="mt-4"
              icon={<Award className="h-6 w-6 text-success" aria-hidden="true" />}
              title={t('learner.revise.done')}
              action={<Button variant="outline" onClick={() => (setIdx(0), qc.invalidateQueries({ queryKey: ['flashcards'] }))}>{t('common.retry')}</Button>}
            />
          )}
          {current && (
            <>
              <button
                type="button"
                onClick={() => setFlipped((f) => !f)}
                aria-pressed={flipped}
                aria-label={flipped ? t('learner.revise.showFront') : t('learner.revise.showBack')}
                className="mt-4 flex min-h-56 w-full flex-col items-center justify-center rounded-3xl border border-line bg-surface-2 p-6 text-center transition-colors hover:border-accent"
              >
                <span className="eyebrow">{flipped ? t('learner.revise.answer') : current.chapter_slug}</span>
                <span className="mt-3 text-lg font-semibold text-ink">{flipped ? current.back : current.front}</span>
                {!flipped && <span className="mt-4 text-xs text-muted">{t('learner.revise.flip')}</span>}
              </button>
              {flipped && (
                <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {GRADES.map((g) => (
                    <button
                      key={g.grade}
                      type="button"
                      disabled={review.isPending}
                      onClick={() => review.mutate({ id: current.id, grade: g.grade })}
                      className={`min-h-tap rounded-2xl border bg-surface px-3 text-sm font-semibold ${g.tone} hover:bg-surface-2`}
                    >
                      {t(g.key)}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </section>
        <WeakTopicsCard />
      </div>
    </LearnerPage>
  );
};

// ---------- F16 search ----------
export const SearchPage: React.FC = () => {
  const { t } = useT();
  const [params, setParams] = useSearchParams();
  const qParam = params.get('q') ?? '';
  const [text, setText] = useState(qParam);
  const [type, setType] = useState<'all' | SearchHit['kind']>('all');
  const q = useSearch(qParam, type === 'all' ? undefined : type);
  const icon = { course: BookOpen, chapter: Layers, video: Video };
  return (
    <LearnerPage title={t('learner.search.title')}>
      <form role="search" className="flex max-w-2xl gap-2" onSubmit={(e) => (e.preventDefault(), setParams(text.trim() ? { q: text.trim() } : {}))}>
        <label htmlFor="search-page-input" className="sr-only">
          {t('common.search')}
        </label>
        <input id="search-page-input" type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder={t('shell.searchPlaceholder')} className={field} />
        <Button type="submit">{t('common.search')}</Button>
      </form>
      <Pills<'all' | SearchHit['kind']>
        className="mt-4"
        label={t('common.filter')}
        value={type}
        onChange={setType}
        options={[
          { id: 'all', label: t('common.all') },
          { id: 'course', label: t('learner.search.type.course') },
          { id: 'chapter', label: t('learner.search.type.chapter') },
          { id: 'video', label: t('learner.search.type.video') },
        ]}
      />
      <div className="mt-6 max-w-3xl" aria-live="polite">
        {qParam.length < 2 && <EmptyState icon={<SearchIcon className="h-6 w-6" aria-hidden="true" />} title={t('learner.search.hint')} />}
        {q.isLoading && <Skeleton className="h-40 w-full" />}
        {q.isError && <ErrorState onRetry={() => q.refetch()} />}
        {q.data?.length === 0 && <EmptyState title={t('common.noResults')} />}
        <ul className="divide-y divide-line overflow-hidden rounded-3xl border border-line bg-surface empty:hidden">
          {q.data?.map((h) => {
            const Icon = icon[h.kind];
            return (
              <li key={`${h.kind}-${h.id}`}>
                <Link to={h.href} className="flex min-h-tap items-center gap-3 px-5 py-3 hover:bg-surface-2">
                  <Icon className="h-5 w-5 shrink-0 text-accent" aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-ink">{h.title}</span>
                    {h.subtitle && <span className="block text-xs text-muted">{h.subtitle}</span>}
                  </span>
                  <Badge tone="neutral">{t(`learner.search.type.${h.kind}` as TKey)}</Badge>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </LearnerPage>
  );
};

// ---------- tests hub ----------
export const TestsPage: React.FC = () => {
  const { t } = useT();
  const tiles: { to: string; title: TKey; body: TKey; icon: React.ComponentType<{ className?: string }>; tone: string }[] = [
    // MIGRATION-NOTE (audit 2026-12-14): practice -> the old assessment flow (/landing); the /diagnostic placeholder
    // tile was removed (no diagnostic engine exists; /diagnostic redirects to /landing).
    { to: '/landing', title: 'learner.tests.practice', body: 'learner.tests.practiceBody', icon: ClipboardCheck, tone: 'bg-accent-soft text-accent' },
    { to: '/exam', title: 'learner.tests.exam', body: 'learner.tests.examBody', icon: Target, tone: 'bg-indigo-soft text-indigo' },
    { to: '/app/revise', title: 'learner.tests.revise', body: 'learner.tests.reviseBody', icon: Layers, tone: 'bg-teal-soft text-teal' },
  ];
  return (
    <LearnerPage title={t('learner.tests.title')} actions={<ButtonLink to="/app/reports" variant="outline">{t('learner.reports.title')}</ButtonLink>}>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <ul className="grid gap-4 sm:grid-cols-2">
          {tiles.map(({ to, title, body, icon: Icon, tone }) => (
            <li key={to}>
              <Link to={to} className={`${card} flex h-full flex-col gap-3 transition-shadow hover:shadow-2`}>
                <span className={`flex h-12 w-12 items-center justify-center rounded-2xl ${tone}`}>
                  <Icon className="h-6 w-6" aria-hidden="true" />
                </span>
                <span className="text-base font-semibold text-ink">{t(title)}</span>
                <span className="text-sm text-muted">{t(body)}</span>
              </Link>
            </li>
          ))}
        </ul>
        <WeakTopicsCard />
      </div>
    </LearnerPage>
  );
};

// ---------- reports (F2 stats, F11 radar, exam report) ----------
export const ReportsPage: React.FC = () => {
  const { t, lang } = useT();
  const { id } = useParams();
  const g = useGamification();
  const badges = useBadges();
  const exam = useMemo(() => {
    if (!id || typeof window === 'undefined') return null;
    try {
      return JSON.parse(window.sessionStorage.getItem(`ek-exam-${id}`) ?? 'null') as { title: string; correct: number; total: number; perSection: { label: string; correct: number; total: number }[] } | null;
    } catch {
      return null;
    }
  }, [id]);
  const s = g.data?.stats;
  return (
    <LearnerPage title={id ? t('learner.report.title') : t('learner.reports.title')}>
      {id && (
        <section className={`${card} mb-6`} aria-labelledby="exam-report">
          <h2 id="exam-report" className="type-h3 text-ink">
            {exam?.title ?? t('learner.report.title')}
          </h2>
          {!exam ? (
            <EmptyState className="mt-4" title={t('learner.report.missing')} action={<ButtonLink to="/app/exam">{t('learner.tests.exam')}</ButtonLink>} />
          ) : (
            <div className="mt-4 flex flex-wrap items-center gap-8">
              <ProgressRing percent={(exam.correct / Math.max(1, exam.total)) * 100} size={120} strokeWidth={10} label={t('learner.exam.score')}>
                <span className="text-2xl font-semibold tabular text-ink">
                  {exam.correct}/{exam.total}
                </span>
              </ProgressRing>
              <div className="min-w-[16rem] flex-1">
                <BarChart caption={t('learner.report.bySection')} labels={exam.perSection.map((p) => p.label)} series={[{ label: t('learner.report.correct'), values: exam.perSection.map((p) => p.correct) }]} />
              </div>
            </div>
          )}
        </section>
      )}
      {g.isError && <ErrorState onRetry={() => g.refetch()} />}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {s ? (
          <>
            <StatBlock label={t('learner.home.xp')} value={s.xp} icon={<Award className="h-5 w-5" />} />
            <StatBlock label={t('learner.home.streak')} value={s.current_streak} detail={t('learner.home.longest', { n: s.longest_streak })} tone="warning" icon={<Flame className="h-5 w-5" />} />
            <StatBlock label={t('learner.reports.today')} value={`${s.today.minutes}/${s.daily_goal_minutes}`} detail={t('common.minutes')} tone="teal" icon={<CalendarClock className="h-5 w-5" />} />
            <StatBlock label={t('learner.reports.checks')} value={s.today.checks_answered} tone="indigo" icon={<ClipboardCheck className="h-5 w-5" />} />
          </>
        ) : (
          [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24" />)
        )}
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <section className={card} aria-labelledby="badges-title">
          <h2 id="badges-title" className="text-base font-semibold text-ink">
            {t('learner.home.badges')}
          </h2>
          {badges.isLoading && <Skeleton className="mt-3 h-24 w-full" />}
          <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {badges.data?.map((b) => (
              <li key={b.code} className={`rounded-2xl border p-3 text-center text-sm ${b.earned ? 'border-accent bg-accent-soft text-ink' : 'border-line text-muted'}`}>
                <Award className={`mx-auto h-7 w-7 ${b.earned ? 'text-accent' : 'text-muted'}`} aria-hidden="true" />
                <p className="mt-1 font-medium">{lang === 'hi' && b.title_hi ? b.title_hi : b.title}</p>
                <p className="text-xs">{b.earned ? t('learner.badge.earned') : t('learner.badge.locked')}</p>
              </li>
            ))}
          </ul>
        </section>
        <WeakTopicsCard />
      </div>
    </LearnerPage>
  );
};

// ---------- learning path (F13 plan as a path) ----------
export const LearningPathPage: React.FC = () => {
  const { t } = useT();
  const qc = useQueryClient();
  const plan = usePlan();
  const [form, setForm] = useState({ exam_name: '', exam_date: '', hours_per_day: 2 });
  const gen = useMutation({ mutationFn: () => generatePlan(form), onSuccess: (p) => qc.setQueryData(['plan'], p), onError: () => toast(t('common.errorTitle'), 'error') });
  const tick = useMutation({ mutationFn: ({ i, done }: { i: number; done: boolean }) => toggleTask(i, done), onSuccess: (p) => qc.setQueryData(['plan'], p) });
  const p = plan.data;
  const done = p?.weekly_schedule.filter((x) => x.completed).length ?? 0;
  return (
    <LearnerPage title={t('learner.path.title')} eyebrow={p ? t('learner.home.daysLeft', { n: p.days_left, exam: p.exam_name }) : undefined}>
      <div className="grid gap-6 xl:grid-cols-[360px_minmax(0,1fr)]">
        <form
          className={`${card} space-y-3 self-start`}
          onSubmit={(e) => (e.preventDefault(), form.exam_name && form.exam_date && gen.mutate())}
          aria-labelledby="plan-form-title"
        >
          <h2 id="plan-form-title" className="text-base font-semibold text-ink">
            {p ? t('learner.path.regenerate') : t('learner.path.create')}
          </h2>
          <label className="block text-sm font-medium text-ink">
            {t('learner.planner.exam')}
            <input required value={form.exam_name} maxLength={80} onChange={(e) => setForm({ ...form, exam_name: e.target.value })} className={`${field} mt-1`} />
          </label>
          <label className="block text-sm font-medium text-ink">
            {t('learner.planner.date')}
            <input required type="date" value={form.exam_date} onChange={(e) => setForm({ ...form, exam_date: e.target.value })} className={`${field} mt-1`} />
          </label>
          <label className="block text-sm font-medium text-ink">
            {t('learner.planner.hours')}
            <input type="number" min={1} max={10} value={form.hours_per_day} onChange={(e) => setForm({ ...form, hours_per_day: Number(e.target.value) })} className={`${field} mt-1 tabular`} />
          </label>
          <Button type="submit" className="w-full" isLoading={gen.isPending}>
            {t('learner.planner.generate')}
          </Button>
        </form>
        <section aria-labelledby="path-title">
          <h2 id="path-title" className="sr-only">
            {t('learner.path.title')}
          </h2>
          {plan.isLoading && <Skeleton className="h-64 w-full" />}
          {plan.isError && <ErrorState onRetry={() => plan.refetch()} />}
          {plan.data === null && <EmptyState title={t('learner.planner.empty')} />}
          {p && (
            <>
              <ProgressBar percent={(done / Math.max(1, p.weekly_schedule.length)) * 100} label={t('learner.path.title')} />
              <ol className="relative mt-6 space-y-4 border-l-2 border-dashed border-line pl-6">
                {p.weekly_schedule.map((task) => (
                  <li key={task.index} className="relative">
                    <span
                      aria-hidden="true"
                      className={`absolute left-[-33px] top-3 h-4 w-4 rounded-pill border-2 ${task.completed ? 'border-success bg-success' : 'border-accent bg-surface'}`}
                    />
                    <label className={`${card} flex cursor-pointer items-center gap-3 py-3`}>
                      <input
                        type="checkbox"
                        checked={!!task.completed}
                        onChange={(e) => tick.mutate({ i: task.index, done: e.target.checked })}
                        className="h-5 w-5 accent-(--ek-accent)"
                      />
                      <span className="min-w-0 flex-1">
                        <span className={`block text-sm font-medium ${task.completed ? 'text-muted line-through' : 'text-ink'}`}>{task.task_title}</span>
                        <span className="block text-xs text-muted">
                          {task.day} · {task.minutes} {t('common.minutes')}
                        </span>
                      </span>
                    </label>
                  </li>
                ))}
              </ol>
            </>
          )}
        </section>
      </div>
    </LearnerPage>
  );
};

// ---------- topic (old /topic/:topicId) ----------
export const TopicPage: React.FC = () => {
  const { t } = useT();
  const { topicId = '' } = useParams();
  const topic = decodeURIComponent(topicId).replace(/[-_]+/g, ' ');
  const weak = useWeakTopics();
  const w = weak.data?.items.find((x) => x.topic === decodeURIComponent(topicId));
  const videos = useSearch(w?.label ?? topic, 'video');
  return (
    <LearnerPage title={w?.label ?? topic} eyebrow={t('learner.topic.eyebrow')}>
      {w && (
        <div className="mb-6 max-w-xl">
          <ProgressBar percent={w.mastery * 100} label={t('learner.topic.mastery')} />
          <p className="mt-2 text-sm text-muted">{t('learner.topic.attempts', { correct: w.correct, total: w.attempts })}</p>
        </div>
      )}
      <h2 className="type-h3 mb-3 text-ink">{t('learner.topic.rewatch')}</h2>
      {videos.isLoading && <GridSkeleton />}
      {videos.isError && <ErrorState onRetry={() => videos.refetch()} />}
      {videos.data?.length === 0 && !w?.rewatch?.length && <EmptyState title={t('common.noResults')} />}
      <Grid>
        {[...(w?.rewatch ?? []).map((r) => ({ id: r.video_id, title: r.title })), ...(videos.data ?? [])].map((v) => (
          <li key={v.id}>
            <VideoCard video={{ id: v.id, title: v.title, durationSec: 0, href: `/app/watch/v/${v.id}` }} />
          </li>
        ))}
      </Grid>
      <ButtonLink to="/app/revise" variant="outline" className="mt-6">
        <MessageCircleQuestion className="h-4 w-4" aria-hidden="true" />
        {t('learner.tests.revise')}
      </ButtonLink>
    </LearnerPage>
  );
};

// ---------- F17 live ----------
export const LivePage: React.FC = () => {
  const { t } = useT();
  const q = useLive();
  const reg = useLiveRegistration();
  const fmt = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  return (
    <LearnerPage title={t('learner.live.title')}>
      {q.isLoading && <Skeleton className="h-40 w-full" />}
      {q.isError && <ErrorState onRetry={() => q.refetch()} />}
      {q.data?.items.length === 0 && <EmptyState title={t('learner.live.empty')} />}
      <ul className="grid gap-4 lg:grid-cols-2">
        {q.data?.items.map((s) => {
          const start = new Date(s.scheduled_at).getTime();
          const joinable = s.registered && !!s.join_url && Date.now() > start - 10 * 60_000 && Date.now() < start + s.duration_min * 60_000;
          return (
            <li key={s.id} className={`${card} flex flex-col gap-3`}>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={s.is_cancelled ? 'danger' : 'indigo'}>{s.is_cancelled ? t('learner.live.cancelled') : fmt(s.scheduled_at)}</Badge>
                <span className="text-xs text-muted">
                  {s.duration_min} {t('common.minutes')}
                </span>
              </div>
              <h2 className="text-base font-semibold text-ink">{s.title}</h2>
              <p className="text-sm text-muted">
                {s.faculty_name}
                {s.description ? ` · ${s.description}` : ''}
              </p>
              <div className="mt-auto flex flex-wrap gap-2">
                {joinable && (
                  <a href={s.join_url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-tap items-center rounded-pill bg-accent px-5 text-sm font-semibold text-on-accent">
                    {t('learner.live.join')}
                  </a>
                )}
                {!s.is_cancelled && (
                  <Button
                    size="sm"
                    variant={s.registered ? 'outline' : 'primary'}
                    isLoading={reg.isPending && reg.variables?.id === s.id}
                    onClick={() => reg.mutate({ id: s.id, register: !s.registered }, { onError: () => toast(t('common.errorTitle'), 'error') })}
                  >
                    {s.registered ? t('learner.live.cancelReg') : t('learner.live.register')}
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </LearnerPage>
  );
};

/** Unknown /app/* path: 404 inside the app shell (SSR returns 404 status via routes/paths). */
export const AppNotFound: React.FC = () => (
  <AppShell>
    <StatusScreen code={404} />
  </AppShell>
);
