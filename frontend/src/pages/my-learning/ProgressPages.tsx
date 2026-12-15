/** My Learning: Progress (/my-learning) and My List (/my-learning/list?tab=videos|notes). One lazy chunk. */
import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { BookmarkMinus, Clock, Flame, NotebookPen, Pencil, PlayCircle, Target, Trash2, Trophy, Video } from 'lucide-react';
import {
  editNote,
  getChapterCompletion,
  getNoteList,
  getOverview,
  getVideoList,
  removeNote,
  setGoalVideos,
  toggleVideoSaved,
  type ChapterRow,
  type ListResponse,
  type NoteItem,
  type Overview,
  type VideoItem,
} from '@/api/myLearning';
import { Button, ButtonLink, IconButton } from '@/components/ui/Button';
import { ProgressStat } from '@/components/ui/KitCharts';
import { ConfirmDialog, FilterBar, Select, TextArea } from '@/components/ui/KitTeacher';
import { Modal } from '@/components/ui/Modal';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { Skeleton, toast } from '@/components/ui/Toast';
import { VideoCardSkeleton } from '@/components/ui/VideoCard';
import { useMl } from '@/i18n/myLearning';
import {
  CARD,
  ChapterCompletionRow,
  GoalChips,
  GoalRing,
  MyLearningLayout,
  NextBestCard,
  NoteCard,
  ResumeVideoCard,
  SampleChip,
  SectionHeader,
  SegmentedToggle,
} from '@/components/my-learning/MlKit';

const OVERVIEW = ['ml-overview'] as const;

/** URL-backed state: one search param, default removed from the URL. */
function useParam<T extends string>(name: string, fallback: T): [T, (v: T) => void] {
  const [params, setParams] = useSearchParams();
  const value = (params.get(name) as T | null) ?? fallback;
  const set = (v: T) =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        if (!v || v === fallback) next.delete(name);
        else next.set(name, v);
        return next;
      },
      { replace: true },
    );
  return [value, set];
}

function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = window.setTimeout(() => setV(value), ms);
    return () => window.clearTimeout(id);
  }, [value, ms]);
  return v;
}

// ---------------------------------------------------------------- Progress

const HeaderPanel: React.FC<{ o: Overview }> = ({ o }) => {
  const { t } = useMl();
  const g = o.goal;
  return (
    <section aria-labelledby="ml-hello" className={`${CARD} grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:items-center`}>
      <div className="flex flex-wrap items-center gap-5">
        <GoalRing done={g.videosToday} goal={g.videosPerDay} />
        <div className="min-w-0">
          <h2 id="ml-hello" className="type-h3 text-ink">
            {t('ml.p.hello', { name: o.student.firstName || o.student.name })}
          </h2>
          <p className="mt-1 flex flex-wrap gap-2 text-sm text-muted">
            {[o.student.className, o.student.trackName].filter(Boolean).map((x) => (
              <span key={x} className="rounded-pill border border-line px-2.5 py-0.5">
                {x}
              </span>
            ))}
            {o.profiles.length > 1 && (
              <Link to="/profiles?next=%2Fmy-learning" className="inline-flex min-h-[28px] items-center rounded-pill px-2.5 font-semibold text-accent underline-offset-4 hover:underline">
                {t('ml.p.switchProfile')}
              </Link>
            )}
          </p>
          <p className="mt-2 font-semibold text-ink">{t('ml.p.goalOf', { done: g.videosToday, goal: g.videosPerDay })}</p>
          <p className="text-sm text-muted">{g.met ? t('ml.p.goalMet') : t('ml.p.goalNudge')}</p>
        </div>
      </div>
      <NextBestCard item={o.nextBest} />
    </section>
  );
};

const GoalPanel: React.FC<{ o: Overview }> = ({ o }) => {
  const { t } = useMl();
  const qc = useQueryClient();
  const save = useMutation({
    mutationFn: setGoalVideos,
    onMutate: async (videosPerDay: number) => {
      await qc.cancelQueries({ queryKey: OVERVIEW });
      const before = qc.getQueryData<Overview>(OVERVIEW);
      if (before) {
        const done = before.goal.videosToday;
        qc.setQueryData<Overview>(OVERVIEW, { ...before, goal: { ...before.goal, videosPerDay, met: done >= videosPerDay, percent: Math.min(100, Math.round((Math.min(done, videosPerDay) / videosPerDay) * 100)) } });
      }
      return { before };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.before) qc.setQueryData(OVERVIEW, ctx.before);
      toast(t('ml.saveError'), 'error');
    },
    onSuccess: (goal) => {
      qc.setQueryData<Overview>(OVERVIEW, (prev) => (prev ? { ...prev, goal } : prev));
      toast(t('ml.p.goalSaved', { n: goal.videosPerDay }), 'success');
    },
  });
  return (
    <section aria-labelledby="ml-goal" className={`${CARD} flex flex-wrap items-center justify-between gap-4`}>
      <div>
        <p id="ml-goal" className="eyebrow">
          {t('ml.p.todaysGoal')}
        </p>
        <p className="mt-1 text-lg font-semibold text-ink">{t('ml.p.goalOf', { done: o.goal.videosToday, goal: o.goal.videosPerDay })}</p>
      </div>
      <div className="flex flex-col gap-2 sm:items-end">
        <GoalChips label={t('ml.p.goalPick')} values={o.goal.allowedValues} value={o.goal.videosPerDay} busy={save.isPending} onChange={(v) => v !== o.goal.videosPerDay && save.mutate(v)} />
        <p className="text-xs text-muted">{t('ml.p.goalHint')}</p>
      </div>
    </section>
  );
};

const Stats: React.FC<{ o: Overview }> = ({ o }) => {
  const { t, num } = useMl();
  const days = (n: number) => (n === 1 ? t('ml.p.day') : t('ml.p.days', { n: num(n) }));
  return (
    <section aria-label={t('ml.p.title')} className="grid grid-cols-2 gap-4 xl:grid-cols-4">
      <ProgressStat icon={<Flame className="h-5 w-5" />} value={days(o.stats.currentStreak)} label={t('ml.p.streak')} />
      <ProgressStat icon={<Target className="h-5 w-5" />} value={days(o.stats.longestStreak)} label={t('ml.p.bestStreak')} />
      <ProgressStat icon={<Clock className="h-5 w-5" />} value={t('ml.p.minutes', { n: num(o.stats.watchedMinutes) })} label={t('ml.p.watched')} />
      <Link to="/my-learning/list?tab=notes" aria-label={`${t('ml.p.notes')}: ${num(o.stats.notesCount)}. ${t('ml.p.openNotes')}`} className="rounded-3xl focus-visible:outline-offset-4 [&>*]:h-full [&>*]:transition-colors [&>*]:hover:border-accent">
        <ProgressStat icon={<NotebookPen className="h-5 w-5" />} value={num(o.stats.notesCount)} label={t('ml.p.notes')} />
      </Link>
    </section>
  );
};

const ContinueRow: React.FC<{ o: Overview }> = ({ o }) => {
  const { t } = useMl();
  return (
    <section aria-labelledby="ml-continue" className={CARD}>
      <SectionHeader
        id="ml-continue"
        title={t('ml.p.continueWatching')}
        actions={
          <Link to="/continue-watching/all" className="inline-flex min-h-tap items-center px-2 text-sm font-semibold text-accent hover:underline">
            {t('ml.seeAll')}
          </Link>
        }
      />
      {o.continueWatching.length ? (
        <ul className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {o.continueWatching.slice(0, 8).map((v) => (
            <li key={v.contentRef}>
              <ResumeVideoCard v={v} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-2xl bg-surface-2 px-4 py-3 text-sm text-muted">{t('ml.p.noContinue')}</p>
      )}
    </section>
  );
};

type StateFilter = 'all' | 'in_progress' | 'completed' | 'not_started';
type ChapterSort = 'recent' | 'progress' | 'syllabus';

const ChapterSection: React.FC = () => {
  const { t, num } = useMl();
  const [subject, setSubject] = useParam<string>('subject', '');
  const [state, setState] = useParam<StateFilter>('state', 'all');
  const [sort, setSort] = useParam<ChapterSort>('sort', 'recent');
  const q = useInfiniteQuery({
    queryKey: ['ml-chapters', subject, state, sort],
    queryFn: ({ pageParam }) => getChapterCompletion({ subject: subject || undefined, state, sort, page: pageParam, limit: 20 }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.pagination.page < last.pagination.total_pages ? last.pagination.page + 1 : undefined),
  });
  const first = q.data?.pages[0];
  // Regroup by subject across pages (the server sorts; groups keep first-seen order).
  const groups = useMemo(() => {
    const out: { key: string; title: string | null; rows: ChapterRow[] }[] = [];
    for (const p of q.data?.pages ?? [])
      for (const g of p.groups) {
        const key = g.subjectRef ?? '-';
        let hit = out.find((x) => x.key === key);
        if (!hit) out.push((hit = { key, title: g.subjectTitle, rows: [] }));
        hit.rows.push(...g.chapters);
      }
    return out;
  }, [q.data]);
  const shown = groups.reduce((n, g) => n + g.rows.length, 0);
  return (
    <section aria-labelledby="ml-chapters" className={CARD}>
      <SectionHeader
        id="ml-chapters"
        title={t('ml.p.chapters')}
        meta={first ? t('ml.p.chapterTotals', { completed: num(first.totals.completed), inProgress: num(first.totals.inProgress), notStarted: num(first.totals.notStarted) }) : undefined}
        actions={
          <Link to="/my-learning/badges" className="inline-flex min-h-tap items-center gap-1.5 px-2 text-sm font-semibold text-accent hover:underline">
            <Trophy className="h-4 w-4" aria-hidden="true" />
            {t('ml.p.badges')}
          </Link>
        }
      />
      <div className="mb-4 flex flex-wrap gap-2">
        <Select label={t('ml.p.filterSubject')} value={subject} onChange={setSubject} options={[['', t('ml.p.allSubjects')], ...(first?.subjects ?? []).map((s): [string, string] => [s.subjectRef, s.subjectTitle ?? '—'])]} />
        <Select label={t('ml.p.filterState')} value={state} onChange={(v) => setState(v as StateFilter)} options={(['all', 'in_progress', 'completed', 'not_started'] as const).map((s): [string, string] => [s, t(`ml.p.state.${s}`)])} />
        <Select label={t('ml.p.sort')} value={sort} onChange={(v) => setSort(v as ChapterSort)} options={(['recent', 'progress', 'syllabus'] as const).map((s): [string, string] => [s, t(`ml.p.sort.${s}`)])} />
      </div>
      {q.isError ? (
        <ErrorState body={t('ml.loadError')} onRetry={() => q.refetch()} />
      ) : q.isLoading ? (
        <div className="space-y-3" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-20 w-full" />
          ))}
        </div>
      ) : !shown ? (
        <p className="rounded-2xl bg-surface-2 px-4 py-3 text-sm text-muted">{t('ml.p.noChapters')}</p>
      ) : (
        <div className="space-y-6">
          {groups.map((g) => (
            <div key={g.key}>
              {groups.length > 1 && <h3 className="mb-2 text-sm font-semibold uppercase tracking-[0.12em] text-muted">{g.title ?? '—'}</h3>}
              <ul className="space-y-3">
                {g.rows.map((r) => (
                  <ChapterCompletionRow key={r.chapterRef} row={r} />
                ))}
              </ul>
            </div>
          ))}
          {q.hasNextPage && (
            <div className="flex flex-col items-center gap-2">
              <p className="text-xs text-muted">{t('ml.showing', { n: num(shown), total: num(first?.pagination.total ?? shown) })}</p>
              <Button variant="outline" onClick={() => q.fetchNextPage()} isLoading={q.isFetchingNextPage}>
                {t('ml.loadMore')}
              </Button>
            </div>
          )}
        </div>
      )}
    </section>
  );
};

const ProgressSkeleton = () => (
  <div className="space-y-6" aria-busy="true">
    <Skeleton className="h-40 w-full" />
    <Skeleton className="h-24 w-full" />
    <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
      {[0, 1, 2, 3].map((i) => (
        <Skeleton key={i} className="h-28" />
      ))}
    </div>
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {[0, 1, 2].map((i) => (
        <VideoCardSkeleton key={i} />
      ))}
    </div>
  </div>
);

export const ProgressPage: React.FC = () => {
  const { t } = useMl();
  const o = useQuery({ queryKey: OVERVIEW, queryFn: getOverview });
  return (
    <MyLearningLayout title={t('ml.p.title')}>
      {o.isError ? (
        <ErrorState body={t('ml.loadError')} onRetry={() => o.refetch()} />
      ) : !o.data ? (
        <ProgressSkeleton />
      ) : (
        <>
          <HeaderPanel o={o.data} />
          <GoalPanel o={o.data} />
          {o.data.hasActivity ? (
            <>
              <Stats o={o.data} />
              <ContinueRow o={o.data} />
              <ChapterSection />
            </>
          ) : (
            <EmptyState
              icon={<PlayCircle className="h-6 w-6" aria-hidden="true" />}
              title={t('ml.p.newTitle')}
              body={t('ml.p.newBody')}
              action={<ButtonLink to="/home/courses">{t('ml.p.browse')}</ButtonLink>}
            />
          )}
        </>
      )}
    </MyLearningLayout>
  );
};

// ---------------------------------------------------------------- My List

type Tab = 'videos' | 'notes';
type ListSort = 'recent' | 'subject';

function useList(tab: Tab, query: { q?: string; subject?: string; chapter?: string; sort: ListSort }) {
  return useInfiniteQuery({
    queryKey: ['ml-list', tab, query],
    queryFn: ({ pageParam }) => (tab === 'notes' ? getNoteList({ ...query, page: pageParam, limit: 24 }) : getVideoList({ ...query, page: pageParam, limit: 24 })) as Promise<ListResponse<VideoItem | NoteItem>>,
    initialPageParam: 1,
    getNextPageParam: (last) => (last.pagination.page < last.pagination.total_pages ? last.pagination.page + 1 : undefined),
  });
}

type ListData = InfiniteData<ListResponse<VideoItem | NoteItem>>;
const dropFromList = (data: ListData | undefined, keep: (i: VideoItem | NoteItem) => boolean, tab: Tab, removed: number): ListData | undefined =>
  data && {
    ...data,
    pages: data.pages.map((p) => ({ ...p, items: p.items.filter(keep), counts: { ...p.counts, [tab]: Math.max(0, p.counts[tab] - removed) } })),
  };

const SelectBox: React.FC<{ on: boolean; label: string; toggle: () => void }> = ({ on, label, toggle }) => (
  <label className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center">
    <input type="checkbox" checked={on} onChange={toggle} aria-label={label} className="h-5 w-5 accent-[var(--ek-accent)]" />
  </label>
);

export const MyListPage: React.FC = () => {
  const { t, num } = useMl();
  const qc = useQueryClient();
  const [tab, setTab] = useParam<Tab>('tab', 'videos');
  const [subject, setSubject] = useParam<string>('subject', '');
  const [chapter, setChapter] = useParam<string>('chapter', '');
  const [sort, setSort] = useParam<ListSort>('sort', 'recent');
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim());
  const query = { q: q || undefined, subject: subject || undefined, chapter: chapter || undefined, sort };
  const list = useList(tab === 'notes' ? 'notes' : 'videos', query);
  const first = list.data?.pages[0];
  const items = useMemo(() => list.data?.pages.flatMap((p) => p.items) ?? [], [list.data]);
  const counts = first?.counts;
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<NoteItem | null>(null);
  const [draft, setDraft] = useState('');
  const [deleting, setDeleting] = useState<NoteItem[] | null>(null);
  useEffect(() => {
    setPicked(new Set());
    setSelecting(false);
  }, [tab]);
  const key = ['ml-list', tab, query];
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['ml-list'] });
    void qc.invalidateQueries({ queryKey: OVERVIEW });
  };

  const unsave = useMutation({
    mutationFn: async (videos: VideoItem[]) => {
      for (const v of videos) await toggleVideoSaved(v.contentRef);
      return videos;
    },
    onMutate: (videos) => {
      const ids = new Set(videos.map((v) => v.contentRef));
      const before = qc.getQueryData<ListData>(key);
      qc.setQueryData<ListData>(key, (d) => dropFromList(d, (i) => !ids.has((i as VideoItem).contentRef), 'videos', ids.size));
      return { before };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.before) qc.setQueryData(key, ctx.before);
      toast(t('ml.saveError'), 'error');
    },
    onSuccess: (videos) => {
      setPicked(new Set());
      toast(t('ml.l.removed'), 'info', {
        label: t('ml.undo'),
        run: () => {
          void (async () => {
            try {
              for (const v of videos) await toggleVideoSaved(v.contentRef);
              toast(t('ml.l.restored'), 'success');
            } catch {
              toast(t('ml.saveError'), 'error');
            }
            refresh();
          })();
        },
      });
      refresh();
    },
  });
  const saveNote = useMutation({
    mutationFn: (n: { id: string; content: string }) => editNote(n.id, n.content),
    onSuccess: () => {
      setEditing(null);
      toast(t('ml.l.noteSaved'), 'success');
      refresh();
    },
    onError: () => toast(t('ml.saveError'), 'error'),
  });
  const dropNotes = useMutation({
    mutationFn: async (notes: NoteItem[]) => {
      for (const n of notes) await removeNote(n.noteId);
    },
    onSuccess: () => {
      setDeleting(null);
      setPicked(new Set());
      toast(t('ml.l.noteDeleted'), 'success');
      refresh();
    },
    onError: () => toast(t('ml.saveError'), 'error'),
  });

  const idOf = (i: VideoItem | NoteItem) => ('noteId' in i ? i.noteId : i.contentRef);
  const toggle = (id: string) =>
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const chapterOptions = (first?.filters.chapters ?? []).filter((c) => !subject || c.subjectRef === subject);
  const filtered = !!(q || subject || chapter);

  return (
    <MyLearningLayout
      title={t('ml.l.title')}
      subtitle={counts ? t('ml.l.counts', { videos: num(counts.videos), notes: num(counts.notes) }) : undefined}
      actions={
        <SegmentedToggle<Tab>
          label={t('ml.l.show')}
          value={tab}
          onChange={setTab}
          options={[
            { id: 'videos', label: t('ml.l.videos'), count: counts?.videos, icon: <Video className="h-4 w-4" /> },
            { id: 'notes', label: t('ml.l.notes'), count: counts?.notes, icon: <NotebookPen className="h-4 w-4" /> },
          ]}
        />
      }
    >
      <div className="flex flex-col gap-2 lg:flex-row lg:flex-wrap lg:items-center">
        <FilterBar search={search} onSearch={setSearch} searchLabel={tab === 'notes' ? t('ml.l.search') : t('ml.l.searchVideos')}>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:flex lg:flex-wrap [&>select]:!w-full lg:[&>select]:!w-auto">
          <Select
            label={t('ml.p.filterSubject')}
            value={subject}
            onChange={(v) => {
              setSubject(v);
              setChapter('');
            }}
            options={[['', t('ml.p.allSubjects')], ...(first?.filters.subjects ?? []).map((s): [string, string] => [s.subjectRef, s.subjectTitle ?? '—'])]}
          />
          <Select label={t('ml.l.chapter')} value={chapter} onChange={setChapter} options={[['', t('ml.l.allChapters')], ...chapterOptions.map((c): [string, string] => [c.chapterRef, c.chapterTitle ?? '—'])]} />
          <Select label={t('ml.p.sort')} value={sort} onChange={(v) => setSort(v as ListSort)} options={(['recent', 'subject'] as const).map((s): [string, string] => [s, t(`ml.l.sort.${s}`)])} />
          </div>
        </FilterBar>
        {items.length > 0 && (
          <span className="hidden lg:block">
            <Button variant={selecting ? 'accent' : 'outline'} aria-pressed={selecting} onClick={() => (setSelecting(!selecting), setPicked(new Set()))}>
              {t('ml.l.select')}
            </Button>
          </span>
        )}
      </div>

      {selecting && picked.size > 0 && (
        <div role="region" aria-label={t('ml.l.selected', { n: picked.size })} className="sticky top-[76px] z-10 hidden flex-wrap items-center gap-3 rounded-3xl border border-line bg-surface p-3 shadow-2 lg:flex">
          <p className="font-semibold text-ink" aria-live="polite">
            {t('ml.l.selected', { n: num(picked.size) })}
          </p>
          <Button
            variant="danger"
            size="sm"
            onClick={() => {
              const chosen = items.filter((i) => picked.has(idOf(i)));
              if (tab === 'notes') setDeleting(chosen as NoteItem[]);
              else unsave.mutate(chosen as VideoItem[]);
            }}
          >
            {tab === 'notes' ? t('ml.l.deleteSelected') : t('ml.l.removeSelected')}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setPicked(new Set())}>
            {t('ml.l.clearSelection')}
          </Button>
        </div>
      )}

      {list.isError ? (
        <ErrorState body={t('ml.loadError')} onRetry={() => list.refetch()} />
      ) : list.isLoading ? (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true">
          {[0, 1, 2].map((i) => (tab === 'notes' ? <Skeleton key={i} className="h-36" /> : <VideoCardSkeleton key={i} />))}
        </div>
      ) : !items.length ? (
        filtered ? (
          <EmptyState title={t('ml.l.noMatch')} />
        ) : tab === 'notes' ? (
          <EmptyState icon={<NotebookPen className="h-6 w-6" aria-hidden="true" />} title={t('ml.l.emptyNotes')} body={t('ml.l.emptyNotesBody')} action={<ButtonLink to="/home/courses">{t('ml.p.browse')}</ButtonLink>} />
        ) : (
          <EmptyState icon={<Video className="h-6 w-6" aria-hidden="true" />} title={t('ml.l.emptyVideos')} body={t('ml.l.emptyVideosBody')} action={<ButtonLink to="/home/courses">{t('ml.p.browse')}</ButtonLink>} />
        )
      ) : tab === 'notes' ? (
        <ul className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {(items as NoteItem[]).map((n) => (
            <NoteCard
              key={n.noteId}
              note={n}
              select={selecting ? <SelectBox on={picked.has(n.noteId)} label={t('ml.l.selectItem', { title: n.title })} toggle={() => toggle(n.noteId)} /> : undefined}
              actions={
                <>
                  <IconButton
                    label={t('ml.l.editNote')}
                    tone="plain"
                    onClick={() => {
                      setDraft(n.content);
                      setEditing(n);
                    }}
                  >
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                  </IconButton>
                  <IconButton label={`${t('ml.delete')}: ${n.title}`} tone="plain" onClick={() => setDeleting([n])}>
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </IconButton>
                </>
              }
            />
          ))}
        </ul>
      ) : (
        <ul className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {(items as VideoItem[]).map((v) => (
            <li key={v.bookmarkId} className="flex gap-2 rounded-3xl border border-line bg-surface p-3 shadow-1">
              {selecting && <SelectBox on={picked.has(v.contentRef)} label={t('ml.l.selectItem', { title: v.title })} toggle={() => toggle(v.contentRef)} />}
              <div className="min-w-0 flex-1">
                <ResumeVideoCard v={v}>
                  <p className="mt-1 truncate text-sm text-muted">{[v.chapterTitle, v.subjectTitle].filter(Boolean).join(' · ')}</p>
                  <div className="mt-2 flex items-center gap-2">
                    {v.provider && <span className="rounded-pill bg-surface-2 px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide text-muted">{v.provider}</span>}
                    <SampleChip show={v.isSample} />
                    <IconButton label={`${t('ml.l.remove')}: ${v.title}`} tone="plain" className="ml-auto" onClick={() => unsave.mutate([v])}>
                      <BookmarkMinus className="h-5 w-5" aria-hidden="true" />
                    </IconButton>
                  </div>
                </ResumeVideoCard>
              </div>
            </li>
          ))}
        </ul>
      )}
      {list.hasNextPage && (
        <div className="flex justify-center">
          <Button variant="outline" onClick={() => list.fetchNextPage()} isLoading={list.isFetchingNextPage}>
            {t('ml.loadMore')}
          </Button>
        </div>
      )}

      <Modal
        open={!!editing}
        onClose={() => setEditing(null)}
        title={t('ml.l.editNote')}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setEditing(null)}>
              {t('ml.cancel')}
            </Button>
            <Button onClick={() => editing && saveNote.mutate({ id: editing.noteId, content: draft.trim() })} disabled={!draft.trim() || draft.length > 2000} isLoading={saveNote.isPending}>
              {t('ml.save')}
            </Button>
          </div>
        }
      >
        <label htmlFor="ml-note-text" className="mb-1 block text-sm font-medium text-ink">
          {t('ml.l.noteText')}
        </label>
        <TextArea id="ml-note-text" value={draft} maxLength={2000} rows={6} onChange={(e) => setDraft(e.target.value)} />
      </Modal>
      <ConfirmDialog
        open={!!deleting}
        title={t('ml.l.deleteNote')}
        body={t('ml.l.deleteBody')}
        confirmLabel={t('ml.delete')}
        cancelLabel={t('ml.cancel')}
        busy={dropNotes.isPending}
        onConfirm={() => deleting && dropNotes.mutate(deleting)}
        onClose={() => setDeleting(null)}
      />
    </MyLearningLayout>
  );
};
