/**
 * My Learning: Badges (/my-learning/badges), Study Groups (/my-learning/groups, /my-learning/groups/:id) and
 * Live Classes (/my-learning/live). One lazy chunk. Contract: MY-LEARNING-API.md §4–§6.
 * Privacy: group members are "First L" with an opaque memberRef; the leaderboard lists opted-in members only.
 */
import React, { useEffect, useId, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  BellRing,
  BookOpen,
  CalendarCheck,
  CalendarPlus,
  Clock3,
  Copy,
  Flag,
  Flame,
  Lightbulb,
  Lock,
  LogOut,
  Medal,
  Play,
  Plus,
  Radio,
  ShieldAlert,
  Star,
  Target,
  Trophy,
  UserPlus,
  Users,
  Video,
} from 'lucide-react';
import { ApiError } from '@/api/http';
import {
  createMlGroup,
  getBadgeSummary,
  getGroup,
  getGroups,
  getLive,
  getMlBadges,
  joinMlGroup,
  leaveMlGroup,
  registerMlLive,
  reportMlGroup,
  setLeaderboardOptIn,
  unregisterMlLive,
  type BadgeCategory,
  type GroupDetail,
  type LiveItem,
  type MlBadge,
  type ReportReason,
} from '@/api/myLearning';
import { Button, buttonClasses } from '@/components/ui/Button';
import { FIELD } from '@/components/ui/Kit';
import { ConfirmDialog, TextArea } from '@/components/ui/KitTeacher';
import { Modal } from '@/components/ui/Modal';
import { ProgressBar, ProgressRing } from '@/components/ui/ProgressRing';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { Skeleton, toast } from '@/components/ui/Toast';
import { useMl } from '@/i18n/myLearning';
import {
  CARD,
  MyLearningLayout,
  SampleChip,
  SectionHeader,
  SegmentedToggle,
  StatusChip,
} from '@/components/my-learning/MlKit';
import './moreStrings';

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

const copyText = (text: string, done: string) =>
  navigator.clipboard?.writeText(text).then(
    () => toast(done, 'success'),
    () => toast(text),
  );

// ================================================================ Badges

const BADGE_ICONS: Record<string, React.FC<{ className?: string }>> = {
  flame: Flame,
  play: Play,
  medal: Medal,
  target: Target,
  bulb: Lightbulb,
  star: Star,
  trophy: Trophy,
  book: BookOpen,
  calendar: CalendarCheck,
};
const CATEGORIES: BadgeCategory[] = [
  'first_steps',
  'streaks',
  'videos',
  'chapters',
  'quizzes',
  'goals',
  'planner',
  'xp',
];
type BadgeFilter = 'all' | 'unlocked' | 'progress' | 'locked';
const matches = (b: MlBadge, f: BadgeFilter) =>
  f === 'all' ||
  (f === 'unlocked'
    ? b.earned
    : f === 'progress'
      ? !b.earned && b.percent > 0
      : !b.earned && b.percent === 0);

const BadgeIcon: React.FC<{ b: MlBadge; size?: 'md' | 'lg' }> = ({ b, size = 'lg' }) => {
  const Icon = BADGE_ICONS[b.icon] ?? Trophy;
  const box = size === 'lg' ? 'h-16 w-16' : 'h-12 w-12';
  return (
    <span
      className={`relative inline-grid shrink-0 place-items-center rounded-pill border-2 ${box} ${b.earned ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-surface-2 text-muted'}`}
    >
      <Icon className={size === 'lg' ? 'h-7 w-7' : 'h-5 w-5'} aria-hidden="true" />
      {!b.earned && (
        <span className="absolute -bottom-1 -right-1 grid h-6 w-6 place-items-center rounded-pill border border-line bg-surface text-muted">
          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
      )}
    </span>
  );
};

function useBadgeText() {
  const { t, num, date, lang } = useMl();
  const unit = (b: MlBadge) => t(b.remaining === 1 ? `b.unit1.${b.unit}` : `b.unit.${b.unit}`);
  const title = (b: MlBadge) => (lang === 'hi' && b.title_hi ? b.title_hi : b.title);
  const status = (b: MlBadge) =>
    b.earned
      ? b.earned_at
        ? t('b.unlockedOn', { date: date(b.earned_at) })
        : t('b.unlockedNow')
      : b.remaining === 0
        ? t('b.ready')
        : t('b.lockedToGo', { n: num(b.remaining), unit: unit(b) });
  return { t, num, unit, title, status };
}

const NextUpCard: React.FC<{ b: MlBadge }> = ({ b }) => {
  const { t, num, unit, title } = useBadgeText();
  return (
    <li className={`${CARD} flex items-start gap-4 !p-4`}>
      <BadgeIcon b={b} size="md" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-ink">{title(b)}</p>
        <p className="text-sm text-muted">{t(`b.cat.${b.category}`)}</p>
        <ProgressBar
          percent={b.percent}
          label={t('b.progress', { done: num(b.progress), total: num(b.threshold) })}
          className="mt-2"
        />
        <p className="mt-1 text-sm text-ink">
          {t('b.toGo', { n: num(b.remaining), unit: unit(b) })}
        </p>
      </div>
    </li>
  );
};

const BadgeTile: React.FC<{ b: MlBadge }> = ({ b }) => {
  const { title, status } = useBadgeText();
  return (
    <li className="flex flex-col items-center gap-2 text-center" data-badge={b.code}>
      <BadgeIcon b={b} />
      <p className="font-semibold text-ink">{title(b)}</p>
      {b.description && <p className="text-xs text-muted">{b.description}</p>}
      <p className={`text-xs font-semibold ${b.earned ? 'text-success' : 'text-muted'}`}>
        {status(b)}
      </p>
    </li>
  );
};

export const BadgesPage: React.FC = () => {
  const { t, num } = useMl();
  const [filter, setFilter] = useParam<BadgeFilter>('show', 'all');
  const list = useQuery({ queryKey: ['ml-badges'], queryFn: getMlBadges });
  const summary = useQuery({ queryKey: ['ml-badge-summary'], queryFn: getBadgeSummary });
  const badges = useMemo(() => list.data ?? [], [list.data]);
  const nextUp = useMemo(
    () =>
      badges
        .filter((b) => !b.earned && b.percent < 100)
        .sort((a, b) => b.percent - a.percent || a.remaining - b.remaining)
        .slice(0, 3),
    [badges],
  );
  const counts = useMemo(
    () =>
      Object.fromEntries(
        (['all', 'unlocked', 'progress', 'locked'] as BadgeFilter[]).map((f) => [
          f,
          badges.filter((b) => matches(b, f)).length,
        ]),
      ) as Record<BadgeFilter, number>,
    [badges],
  );
  const s = summary.data;
  const groups = CATEGORIES.map((c) => ({ c, all: badges.filter((b) => b.category === c) }))
    .map((g) => ({
      ...g,
      shown: g.all.filter((b) => matches(b, filter)).sort((a, b) => a.threshold - b.threshold),
    }))
    .filter((g) => g.shown.length);
  return (
    <MyLearningLayout title={t('b.title')} subtitle={t('b.subtitle')}>
      {list.isError || summary.isError ? (
        <ErrorState body={t('ml.loadError')} onRetry={() => (list.refetch(), summary.refetch())} />
      ) : !list.data || !s ? (
        <div className="space-y-4">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : (
        <>
          <section
            aria-labelledby="b-summary"
            className={`${CARD} flex flex-wrap items-center gap-4`}
          >
            <span
              aria-hidden="true"
              className="grid h-14 w-14 place-items-center rounded-2xl bg-accent text-on-accent"
            >
              <Trophy className="h-7 w-7" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 id="b-summary" className="text-lg font-semibold text-ink">
                {t('b.title')}
              </h2>
              <p className="text-sm text-muted">
                {t('b.unlocked', { earned: num(s.earned), total: num(s.total) })}
              </p>
            </div>
            <dl className="flex gap-6 text-sm">
              <div>
                <dt className="text-muted">{t('b.streakNow')}</dt>
                <dd className="font-semibold tabular text-ink">
                  {(s.currentStreak === 1 ? t('b.day') : t('b.days', { n: num(s.currentStreak) }))}
                </dd>
              </div>
              <div>
                <dt className="text-muted">{t('b.streakBest')}</dt>
                <dd className="font-semibold tabular text-ink">
                  {(s.longestStreak === 1 ? t('b.day') : t('b.days', { n: num(s.longestStreak) }))}
                </dd>
              </div>
            </dl>
            <ProgressRing percent={s.percent} size={72} strokeWidth={7} label={t('b.ringLabel')}>
              <span className="text-sm font-semibold tabular text-ink">{num(s.percent)}%</span>
            </ProgressRing>
          </section>

          <section aria-labelledby="b-next">
            <SectionHeader id="b-next" title={t('b.nextUp')} meta={t('b.nextUpBody')} />
            {nextUp.length ? (
              <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {nextUp.map((b) => (
                  <NextUpCard key={b.code} b={b} />
                ))}
              </ul>
            ) : (
              <p className={`${CARD} text-sm text-muted`}>{t('b.allDone')}</p>
            )}
          </section>

          {/* Four options with counts do not fit 360px: the strip scrolls instead of the page. */}
          <div className="-mx-1 max-w-full overflow-x-auto px-1 py-1">
            <SegmentedToggle
              label={t('b.show')}
              value={filter}
              onChange={setFilter}
              options={(['all', 'unlocked', 'progress', 'locked'] as BadgeFilter[]).map((f) => ({
                id: f,
                label: t(`b.f.${f}`),
                count: counts[f],
              }))}
            />
          </div>

          {groups.length ? (
            groups.map(({ c, all, shown }) => (
              <section key={c} aria-labelledby={`b-cat-${c}`} className={CARD}>
                <SectionHeader
                  id={`b-cat-${c}`}
                  title={t(`b.cat.${c}`)}
                  meta={`${num(all.filter((b) => b.earned).length)}/${num(all.length)} · ${t(`b.catBody.${c}`)}`}
                />
                <ul className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
                  {shown.map((b) => (
                    <BadgeTile key={b.code} b={b} />
                  ))}
                </ul>
              </section>
            ))
          ) : (
            <EmptyState title={t('b.none')} />
          )}
        </>
      )}
    </MyLearningLayout>
  );
};

// ================================================================ Study groups

const isConsent = (e: unknown) =>
  e instanceof ApiError &&
  e.status === 403 &&
  (e.code === 'consent_required' ||
    (e.body as { code?: string } | undefined)?.code === 'consent_required');

const ConsentPanel: React.FC = () => {
  const { t } = useMl();
  return (
    <section
      role="status"
      className={`${CARD} flex items-start gap-4 border-warning`}
      data-consent="required"
    >
      <span
        aria-hidden="true"
        className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-warning-soft text-warning"
      >
        <ShieldAlert className="h-5 w-5" />
      </span>
      <div>
        <h2 className="font-semibold text-ink">{t('g.consentTitle')}</h2>
        <p className="mt-1 text-sm text-muted">{t('g.consentBody')}</p>
      </div>
    </section>
  );
};

const TextInputField: React.FC<{
  label: string;
  hint: string;
  error?: string;
  value: string;
  onChange: (v: string) => void;
  maxLength: number;
  autoFocus?: boolean;
  upper?: boolean;
}> = ({ label, hint, error, value, onChange, maxLength, autoFocus, upper }) => {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="text-sm font-semibold text-ink">
        {label}
      </label>
      <input
        id={id}
        value={value}
        maxLength={maxLength}
        autoFocus={autoFocus}
        autoComplete="off"
        onChange={(e) =>
          onChange(upper ? e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') : e.target.value)
        }
        aria-describedby={`${id}-hint${error ? ` ${id}-err` : ''}`}
        aria-invalid={Boolean(error) || undefined}
        className={`${FIELD} mt-1 ${upper ? 'font-semibold tracking-widest' : ''}`}
      />
      <p id={`${id}-hint`} className="mt-1 text-xs text-muted">
        {hint}
      </p>
      {error && (
        <p id={`${id}-err`} role="alert" className="mt-1 text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
};

const GroupFormModal: React.FC<{
  mode: 'create' | 'join' | null;
  initialCode: string;
  onClose: () => void;
  onConsent: () => void;
}> = ({ mode, initialCode, onClose, onConsent }) => {
  const { t } = useMl();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    setValue(mode === 'join' ? initialCode : '');
    setError('');
  }, [mode, initialCode]);
  const m = useMutation({
    mutationFn: () => (mode === 'create' ? createMlGroup(value.trim()) : joinMlGroup(value.trim())),
    onSuccess: (g) => {
      qc.invalidateQueries({ queryKey: ['ml-groups'] });
      toast(mode === 'create' ? t('g.created') : t('g.joined', { name: g.name }), 'success');
      onClose();
      navigate(`/my-learning/groups/${g.id}`);
    },
    onError: (e) => {
      if (isConsent(e)) {
        onClose();
        onConsent();
      } else setError(e instanceof ApiError ? e.message : t('ml.loadError'));
    },
  });
  const valid = mode === 'create' ? value.trim().length >= 3 : /^[A-Z0-9]{6,8}$/.test(value);
  return (
    <Modal
      open={mode !== null}
      onClose={onClose}
      title={mode === 'create' ? t('g.create') : t('g.join')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('ml.cancel')}
          </Button>
          <Button form="ml-group-form" type="submit" disabled={!valid} isLoading={m.isPending}>
            {mode === 'create' ? t('g.create') : t('g.join')}
          </Button>
        </>
      }
    >
      <form id="ml-group-form" onSubmit={(e) => (e.preventDefault(), valid && m.mutate())}>
        {mode === 'create' ? (
          <TextInputField
            label={t('g.name')}
            hint={t('g.nameHint')}
            value={value}
            onChange={(v) => (setValue(v), setError(''))}
            maxLength={60}
            error={error}
            autoFocus
          />
        ) : (
          <TextInputField
            label={t('g.code')}
            hint={t('g.codeHint')}
            value={value}
            onChange={(v) => (setValue(v), setError(''))}
            maxLength={8}
            error={error}
            autoFocus
            upper
          />
        )}
      </form>
    </Modal>
  );
};

export const GroupsPage: React.FC = () => {
  const { t, num } = useMl();
  const [params, setParams] = useSearchParams();
  const joinCode = (params.get('join') || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
  const [mode, setMode] = useState<'create' | 'join' | null>(joinCode ? 'join' : null);
  const [consent, setConsent] = useState(false);
  const q = useQuery({ queryKey: ['ml-groups'], queryFn: () => getGroups() });
  const close = () => {
    setMode(null);
    if (joinCode) setParams((p) => (p.delete('join'), p), { replace: true });
  };
  return (
    <MyLearningLayout
      title={t('g.title')}
      subtitle={t('g.subtitle')}
      actions={
        <>
          <Button variant="outline" onClick={() => setMode('join')}>
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            {t('g.join')}
          </Button>
          <Button onClick={() => setMode('create')}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t('g.create')}
          </Button>
        </>
      }
    >
      {consent && <ConsentPanel />}
      <GroupFormModal
        mode={mode}
        initialCode={joinCode}
        onClose={close}
        onConsent={() => setConsent(true)}
      />
      {q.isError ? (
        <ErrorState body={t('ml.loadError')} onRetry={() => q.refetch()} />
      ) : !q.data ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Skeleton className="h-36" />
          <Skeleton className="h-36" />
        </div>
      ) : q.data.items.length ? (
        <section aria-labelledby="g-mine">
          <SectionHeader id="g-mine" title={t('g.mine')} meta={num(q.data.pagination.total)} />
          <ul className="grid gap-4 md:grid-cols-2">
            {q.data.items.map((g) => (
              <li key={g.id} className={`${CARD} flex flex-col gap-3`}>
                <div className="flex flex-wrap items-start gap-2">
                  <h3 className="min-w-0 flex-1 text-base font-semibold text-ink">{g.name}</h3>
                  <StatusChip
                    tone={g.isOwner ? 'accent' : 'neutral'}
                    text={g.isOwner ? t('g.owner') : t('g.member')}
                  />
                </div>
                <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
                  <span className="inline-flex items-center gap-1.5">
                    <Users className="h-4 w-4" aria-hidden="true" />
                    {t('g.members', { n: num(g.memberCount) })}
                  </span>
                  {g.inviteCode && (
                    <span className="inline-flex items-center gap-1">
                      {t('g.code')}:{' '}
                      <span className="font-semibold tracking-widest text-ink">{g.inviteCode}</span>
                      <button
                        type="button"
                        onClick={() => copyText(g.inviteCode!, t('g.copied'))}
                        aria-label={t('g.copyCode', { code: g.inviteCode })}
                        className="grid h-11 w-11 place-items-center rounded-2xl text-muted hover:bg-surface-2 hover:text-ink"
                      >
                        <Copy className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </span>
                  )}
                </p>
                <Link
                  to={`/my-learning/groups/${g.id}`}
                  className="mt-auto inline-flex min-h-tap items-center self-start text-sm font-semibold text-accent hover:underline"
                >
                  {t('g.open')}
                  <span className="sr-only">: {g.name}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <EmptyState
          icon={<Users className="h-6 w-6" aria-hidden="true" />}
          title={t('g.emptyTitle')}
          body={t('g.emptyBody')}
          action={
            <Button onClick={() => setMode('create')}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t('g.create')}
            </Button>
          }
        />
      )}
    </MyLearningLayout>
  );
};

const REASONS: ReportReason[] = ['spam', 'abuse', 'unsafe', 'other'];

const ReportModal: React.FC<{
  group: GroupDetail;
  target: { memberRef?: string; name?: string } | null;
  onClose: () => void;
  onConsent: () => void;
}> = ({ group, target, onClose, onConsent }) => {
  const { t } = useMl();
  const [reason, setReason] = useState<ReportReason>('spam');
  const [note, setNote] = useState('');
  const noteId = useId();
  useEffect(() => {
    setReason('spam');
    setNote('');
  }, [target]);
  const m = useMutation({
    mutationFn: () =>
      reportMlGroup(group.id, {
        ...(target?.memberRef ? { memberRef: target.memberRef } : {}),
        reason,
        ...(note.trim() ? { note: note.trim() } : {}),
      }),
    onSuccess: () => (toast(t('g.reported'), 'success'), onClose()),
    onError: (e) =>
      isConsent(e)
        ? (onClose(), onConsent())
        : toast(e instanceof ApiError ? e.message : t('ml.loadError'), 'error'),
  });
  return (
    <Modal
      open={target !== null}
      onClose={onClose}
      title={target?.name ? t('g.reportMember', { name: target.name }) : t('g.reportGroup')}
      description={t('g.reportBody')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('ml.cancel')}
          </Button>
          <Button variant="danger" form="ml-report-form" type="submit" isLoading={m.isPending}>
            {t('g.send')}
          </Button>
        </>
      }
    >
      <form
        id="ml-report-form"
        onSubmit={(e) => (e.preventDefault(), m.mutate())}
        className="space-y-4"
      >
        <fieldset>
          <legend className="text-sm font-semibold text-ink">{t('g.reason')}</legend>
          <div className="mt-2 grid gap-2">
            {REASONS.map((r) => (
              <label
                key={r}
                className={`flex min-h-tap cursor-pointer items-center gap-3 rounded-2xl border px-4 ${reason === r ? 'border-accent bg-accent-soft' : 'border-line'}`}
              >
                <input
                  type="radio"
                  name="reason"
                  value={r}
                  checked={reason === r}
                  onChange={() => setReason(r)}
                  className="h-4 w-4 accent-[var(--ek-accent)]"
                />
                <span className="text-sm text-ink">{t(`g.reason.${r}`)}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div>
          <label htmlFor={noteId} className="text-sm font-semibold text-ink">
            {t('g.note')}
          </label>
          <TextArea
            id={noteId}
            value={note}
            maxLength={500}
            rows={3}
            onChange={(e) => setNote(e.target.value)}
            className="mt-1"
          />
        </div>
      </form>
    </Modal>
  );
};

export const GroupDetailPage: React.FC = () => {
  const { t, num } = useMl();
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [consent, setConsent] = useState(false);
  const [report, setReport] = useState<{ memberRef?: string; name?: string } | null>(null);
  const [leaving, setLeaving] = useState(false);
  const q = useQuery({
    queryKey: ['ml-group', id],
    queryFn: () => getGroup(id),
    retry: (n, e) => !(e instanceof ApiError && e.status < 500) && n < 2,
  });
  const optIn = useMutation({
    mutationFn: (on: boolean) => setLeaderboardOptIn(on),
    onSuccess: (r) => (
      qc.invalidateQueries({ queryKey: ['ml-group', id] }),
      toast(r.opted_in ? t('g.optedIn') : t('g.optedOut'), 'success')
    ),
    onError: () => toast(t('ml.loadError'), 'error'),
  });
  const leave = useMutation({
    mutationFn: () => leaveMlGroup(id),
    onSuccess: () => (
      qc.invalidateQueries({ queryKey: ['ml-groups'] }),
      toast(t('g.left'), 'success'),
      navigate('/my-learning/groups')
    ),
    onError: () => toast(t('ml.loadError'), 'error'),
  });
  const g = q.data;
  const notFound =
    q.error instanceof ApiError && (q.error.status === 404 || q.error.status === 422);
  return (
    <MyLearningLayout title={g?.name ?? t('g.title')} back="/my-learning/groups">
      {(consent || g?.consentRequired) && <ConsentPanel />}
      {notFound ? (
        <EmptyState
          title={t('g.notFound')}
          action={
            <Link to="/my-learning/groups" className={buttonClasses('outline')}>
              {t('g.back')}
            </Link>
          }
        />
      ) : q.isError ? (
        <ErrorState body={t('ml.loadError')} onRetry={() => q.refetch()} />
      ) : !g ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Skeleton className="h-64" />
          <Skeleton className="h-64" />
        </div>
      ) : (
        <>
          {g.isOwner && g.inviteCode && (
            <section
              aria-labelledby="g-invite"
              className={`${CARD} flex flex-wrap items-center gap-4`}
            >
              <div className="min-w-0 flex-1">
                <h2 id="g-invite" className="text-base font-semibold text-ink">
                  {t('g.invite')}
                </h2>
                <p className="text-sm text-muted">{t('g.inviteBody')}</p>
              </div>
              <p
                className="rounded-2xl bg-surface-2 px-4 py-2 text-lg font-semibold tracking-widest text-ink"
                aria-label={`${t('g.code')}: ${g.inviteCode.split('').join(' ')}`}
              >
                {g.inviteCode}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => copyText(g.inviteCode!, t('g.copied'))}>
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('g.copy')}
                </Button>
                {g.shareUrl && (
                  <Button
                    variant="outline"
                    onClick={() =>
                      copyText(`${window.location.origin}${g.shareUrl}`, t('g.copied'))
                    }
                  >
                    {t('g.copyLink')}
                  </Button>
                )}
              </div>
            </section>
          )}
          <div className="grid gap-6 lg:grid-cols-2">
            <section aria-labelledby="g-members" className={CARD}>
              <SectionHeader
                id="g-members"
                title={t('g.membersTitle')}
                meta={num(g.members.length)}
              />
              <ul className="divide-y divide-line">
                {g.members.map((m) => (
                  <li key={m.memberRef} className="flex min-h-tap items-center gap-3 py-2">
                    <span
                      aria-hidden="true"
                      className="grid h-10 w-10 shrink-0 place-items-center rounded-pill bg-accent-soft font-semibold text-accent"
                    >
                      {m.displayName.charAt(0).toUpperCase()}
                    </span>
                    <span className="min-w-0 flex-1 truncate font-medium text-ink">
                      {m.displayName}
                    </span>
                    {m.you ? (
                      <StatusChip tone="accent" text={t('g.you')} />
                    ) : (
                      <button
                        type="button"
                        onClick={() => setReport({ memberRef: m.memberRef, name: m.displayName })}
                        aria-label={t('g.reportMember', { name: m.displayName })}
                        className="inline-flex min-h-tap items-center gap-1.5 rounded-2xl px-3 text-sm font-medium text-muted hover:bg-surface-2 hover:text-ink"
                      >
                        <Flag className="h-4 w-4" aria-hidden="true" />
                        {t('g.report')}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
            <section aria-labelledby="g-board" className={CARD}>
              <SectionHeader id="g-board" title={t('g.board')} />
              <p className="-mt-2 mb-3 text-sm text-muted">{t('g.boardBody')}</p>
              {g.leaderboard.length ? (
                <ol className="divide-y divide-line">
                  {g.leaderboard.map((r) => (
                    <li key={r.memberRef} className="flex min-h-tap items-center gap-3 py-2">
                      <span
                        className={`grid h-9 w-9 shrink-0 place-items-center rounded-pill text-sm font-semibold tabular ${r.rank === 1 ? 'bg-accent text-on-accent' : 'bg-surface-2 text-ink'}`}
                      >
                        <span className="sr-only">{t('g.rank', { n: r.rank })}</span>
                        <span aria-hidden="true">{num(r.rank)}</span>
                      </span>
                      <span className="min-w-0 flex-1 truncate font-medium text-ink">
                        {r.displayName}
                      </span>
                      <span className="text-sm font-semibold tabular text-ink">
                        {t('g.xp', { n: num(r.xp) })}
                      </span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="rounded-2xl bg-surface-2 p-4 text-sm text-muted">
                  {t('g.boardEmpty')}
                </p>
              )}
              <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-2xl border border-line p-3">
                <input
                  type="checkbox"
                  checked={g.youOptedIn}
                  disabled={optIn.isPending}
                  onChange={(e) => optIn.mutate(e.target.checked)}
                  className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--ek-accent)]"
                />
                <span>
                  <span className="block text-sm font-semibold text-ink">{t('g.optIn')}</span>
                  <span className="block text-xs text-muted">{t('g.optInBody')}</span>
                </span>
              </label>
            </section>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setReport({})}>
              <Flag className="h-4 w-4" aria-hidden="true" />
              {t('g.reportGroup')}
            </Button>
            <Button variant="ghost" onClick={() => setLeaving(true)}>
              <LogOut className="h-4 w-4" aria-hidden="true" />
              {t('g.leave')}
            </Button>
          </div>
          <ReportModal
            group={g}
            target={report}
            onClose={() => setReport(null)}
            onConsent={() => setConsent(true)}
          />
          <ConfirmDialog
            open={leaving}
            title={t('g.leaveTitle', { name: g.name })}
            body={t('g.leaveBody')}
            confirmLabel={t('g.leave')}
            cancelLabel={t('ml.cancel')}
            busy={leave.isPending}
            onConfirm={() => leave.mutate()}
            onClose={() => setLeaving(false)}
          />
        </>
      )}
    </MyLearningLayout>
  );
};

// ================================================================ Live classes

const IST_DAY = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const istDayOf = (d: Date | string) => IST_DAY.format(new Date(d));

/** Client-side .ics (RFC 5545) for one class, with a 10-minute alarm. */
export function liveIcs(s: LiveItem, pageUrl: string, now = new Date()): string {
  const stamp = (d: Date | string) =>
    new Date(d)
      .toISOString()
      .replace(/[-:]/g, '')
      .replace(/\.\d{3}/, '');
  const esc = (v: string) => v.replace(/[\\;,]/g, (m) => `\\${m}`).replace(/\r?\n/g, '\\n');
  const description = [s.description, s.facultyName, pageUrl].filter(Boolean).join('\n');
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Ekluvya//Live Classes//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:live-${s.id}@ekluvya`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART:${stamp(s.scheduledAt)}`,
    `DTEND:${stamp(s.endsAt)}`,
    `SUMMARY:${esc(s.title)}`,
    `DESCRIPTION:${esc(description)}`,
    `URL:${pageUrl}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT10M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${esc(s.title)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}

const downloadIcs = (s: LiveItem) => {
  const blob = new Blob([liveIcs(s, `${window.location.origin}/my-learning/live`)], {
    type: 'text/calendar;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), {
    href: url,
    download: `${s.title.replace(/[^\w-]+/g, '-').slice(0, 60) || 'live-class'}.ics`,
  });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

/** Re-renders every 30 s so countdowns and the join window stay current. */
function useNow(ms = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(id);
  }, [ms]);
  return now;
}

const JOIN_EARLY_MS = 10 * 60_000;

const LiveCard: React.FC<{ s: LiveItem; now: number }> = ({ s, now }) => {
  const { t, num, date } = useMl();
  const qc = useQueryClient();
  const toggle = useMutation({
    mutationFn: () => (s.registered ? unregisterMlLive(s.id) : registerMlLive(s.id)),
    onSuccess: () => (
      qc.invalidateQueries({ queryKey: ['ml-live'] }),
      toast(s.registered ? t('lv.reminderOff') : t('lv.registered'), 'success')
    ),
    onError: (e) =>
      toast(e instanceof ApiError && e.status === 409 ? t('lv.full') : t('ml.loadError'), 'error'),
  });
  const ended = s.status === 'ended';
  const live = s.status === 'live';
  const opensIn = new Date(s.scheduledAt).getTime() - JOIN_EARLY_MS - now;
  const wait = (msLeft: number) => {
    const mins = Math.max(1, Math.ceil(msLeft / 60_000));
    return mins >= 60
      ? t('lv.timeHM', { h: num(Math.floor(mins / 60)), m: num(mins % 60) })
      : t('ml.min', { n: num(mins) });
  };
  const meta = [
    s.subject,
    s.className ? t('lv.classN', { n: s.className.replace(/^class\s*/i, '') }) : null,
    s.facultyName,
    t('ml.min', { n: num(s.durationMin) }),
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <li
      className={`${CARD} flex flex-col gap-3 lg:flex-row lg:items-center ${live ? 'border-accent' : ''}`}
      data-live={s.id}
    >
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <StatusChip
            tone="neutral"
            icon={<Clock3 />}
            text={date(s.scheduledAt, { hour: 'numeric', minute: '2-digit' })}
          />
          {live && <StatusChip tone="danger" icon={<Radio />} text={t('lv.liveNow')} />}
          {ended && <StatusChip tone="neutral" text={t('lv.ended')} />}
          <SampleChip show={s.isSample} />
        </div>
        <h3 className="mt-2 text-base font-semibold text-ink">{s.title}</h3>
        <p className="text-sm text-muted">{meta}</p>
        {!ended && s.registered && !s.joinUrl && opensIn > 0 && (
          <p className="mt-1 text-sm text-ink">{t('lv.opensIn', { time: wait(opensIn) })}</p>
        )}
      </div>
      {!ended && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={s.registered ? 'accent' : 'outline'}
            aria-pressed={s.registered}
            isLoading={toggle.isPending}
            onClick={() => toggle.mutate()}
          >
            {s.registered ? (
              <BellRing className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Bell className="h-4 w-4" aria-hidden="true" />
            )}
            {s.registered ? t('lv.reminderOn') : t('lv.remind')}
          </Button>
          {s.registered && (
            <Button variant="ghost" onClick={() => downloadIcs(s)}>
              <CalendarPlus className="h-4 w-4" aria-hidden="true" />
              {t('lv.calendar')}
            </Button>
          )}
          {s.joinUrl ? (
            <a
              href={s.joinUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonClasses('primary')}
              aria-label={t('lv.joinTitle', { title: s.title })}
            >
              <Video className="h-4 w-4" aria-hidden="true" />
              {t('lv.join')}
            </a>
          ) : (
            <Button
              disabled
              title={s.registered ? undefined : t('lv.registerToJoin')}
              aria-label={`${t('lv.join')}: ${s.registered ? t('lv.opensIn', { time: wait(Math.max(opensIn, 60_000)) }) : t('lv.registerToJoin')}`}
            >
              <Video className="h-4 w-4" aria-hidden="true" />
              {t('lv.join')}
            </Button>
          )}
        </div>
      )}
    </li>
  );
};

export const LivePage: React.FC = () => {
  const { t, num, date } = useMl();
  const [when, setWhen] = useParam<'upcoming' | 'past'>('when', 'upcoming');
  const now = useNow();
  const q = useQuery({
    queryKey: ['ml-live', when],
    queryFn: () => getLive(when),
    refetchInterval: 60_000,
  });
  const days = useMemo(() => {
    const out: { key: string; items: LiveItem[] }[] = [];
    for (const s of q.data?.items ?? []) {
      const key = istDayOf(s.scheduledAt);
      const last = out[out.length - 1];
      if (last?.key === key) last.items.push(s);
      else out.push({ key, items: [s] });
    }
    return out;
  }, [q.data]);
  const today = istDayOf(new Date(now));
  const tomorrow = istDayOf(new Date(now + 86_400_000));
  const dayLabel = (key: string) =>
    key === today
      ? t('lv.today')
      : key === tomorrow
        ? t('lv.tomorrow')
        : date(key, { weekday: 'long', day: 'numeric', month: 'short' });
  const counts = q.data?.counts;
  return (
    <MyLearningLayout
      title={t('lv.title')}
      subtitle={
        counts
          ? t('lv.counts', { upcoming: num(counts.upcoming), live: num(counts.liveNow) })
          : undefined
      }
    >
      <SegmentedToggle
        label={t('lv.show')}
        value={when}
        onChange={setWhen}
        options={[
          { id: 'upcoming', label: t('lv.upcoming'), count: counts?.upcoming },
          { id: 'past', label: t('lv.past') },
        ]}
      />
      {q.isError ? (
        <ErrorState body={t('ml.loadError')} onRetry={() => q.refetch()} />
      ) : !q.data ? (
        <div className="space-y-3">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
      ) : days.length ? (
        days.map((d) => (
          <section key={d.key} aria-labelledby={`lv-${d.key}`}>
            <h2
              id={`lv-${d.key}`}
              className="mb-3 text-xs font-semibold uppercase tracking-widest text-muted"
            >
              {dayLabel(d.key)}
            </h2>
            <ul className="space-y-3">
              {d.items.map((s) => (
                <LiveCard key={s.id} s={s} now={now} />
              ))}
            </ul>
          </section>
        ))
      ) : when === 'past' ? (
        <EmptyState title={t('lv.pastEmpty')} />
      ) : (
        <EmptyState
          icon={<Video className="h-6 w-6" aria-hidden="true" />}
          title={t('lv.emptyTitle')}
          body={t('lv.emptyBody')}
        />
      )}
    </MyLearningLayout>
  );
};
