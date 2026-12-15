/**
 * My Learning study planner (MY-LEARNING-API.md §3), one lazy chunk:
 *   /my-learning/planner             plans list
 *   /my-learning/planner/new         4-step wizard (sessionStorage draft, live "Your plan so far", fixes with effects)
 *   /my-learning/planner/:id/edit    the same wizard, re-plans from today
 *   /my-learning/planner/:id         plan view (?week=&day=): unsaved banner, Today, week strip, day panel, overflow
 * Every count on screen comes from the API's one definition (itemsDone/itemsTotal, sessionsDone/sessionsTotal).
 */
import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  BookOpenCheck,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Copy,
  Layers,
  ListChecks,
  MoreVertical,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Route,
  RotateCcw,
  Star,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  completePlanItem,
  createPlan,
  deletePlan,
  getPlan,
  getPlannerOptions,
  itemHref,
  listPlans,
  planAction,
  previewPlan,
  updatePlan,
  type FitStatus,
  type Fix,
  type Plan,
  type PlanInput,
  type PlanItem,
  type PlanSession,
  type PlanStatus,
  type PlanSummary,
  type PlannerOptions,
} from '@/api/planner';
import { Button, ButtonLink, IconButton } from '@/components/ui/Button';
import { FIELD } from '@/components/ui/Kit';
import { ConfirmDialog, Select } from '@/components/ui/KitTeacher';
import { ProgressBar } from '@/components/ui/ProgressRing';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { Skeleton, toast } from '@/components/ui/Toast';
import { useMl } from '@/i18n/myLearning';
import { CARD, MyLearningLayout, SampleChip, SegmentedToggle, StatusChip, type Tone } from '@/components/my-learning/MlKit';
import './plannerStrings';

/* ------------------------------------------------------------------ helpers */

const PLANS = ['planner', 'plans'] as const;
const planKey = (id: string, week?: string) => ['planner', 'plan', id, week ?? ''] as const;
const istToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** ISO weekday 1-7 → a Monday-based sample date, for localised weekday names. */
const weekdayDate = (iso: number) => `2027-01-${String(3 + iso).padStart(2, '0')}`;

const FIT_TONE: Record<FitStatus, Tone> = { on_track: 'success', tight: 'warning', not_enough: 'danger' };
const FIT_ICON: Record<FitStatus, React.ReactNode> = { on_track: <CheckCircle2 />, tight: <AlertTriangle />, not_enough: <XCircle /> };
const PLAN_TONE: Record<PlanStatus, Tone> = { active: 'accent', paused: 'neutral', completed: 'success', exam_passed: 'neutral' };
const ITEM_ICON: Record<PlanItem['type'], React.ReactNode> = {
  video: <Play className="h-4 w-4" aria-hidden="true" />,
  flashcards: <Layers className="h-4 w-4" aria-hidden="true" />,
  practice: <ListChecks className="h-4 w-4" aria-hidden="true" />,
  revision: <RotateCcw className="h-4 w-4" aria-hidden="true" />,
};

const FitChip: React.FC<{ status: FitStatus }> = ({ status }) => {
  const { t } = useMl();
  return <StatusChip tone={FIT_TONE[status]} icon={FIT_ICON[status]} text={t(`pl.fit.${status}`)} />;
};

/** Days list as "Mon–Sat" style text, or individual names. */
function useDaysText() {
  const { date } = useMl();
  return (days: number[]) => {
    const sorted = [...days].sort((a, b) => a - b);
    const name = (d: number) => date(weekdayDate(d), { weekday: 'short' });
    const contiguous = sorted.every((d, i) => i === 0 || d === sorted[i - 1] + 1);
    return contiguous && sorted.length > 2 ? `${name(sorted[0])}–${name(sorted[sorted.length - 1])}` : sorted.map(name).join(', ');
  };
}

/** Accessible actions menu: button + role=menu, arrow keys, Esc closes and returns focus, outside click closes. */
const ActionsMenu: React.FC<{ label: string; items: { key: string; label: string; icon: React.ReactNode; onSelect: () => void; danger?: boolean }[] }> = ({ label, items }) => {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLUListElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return undefined;
    menu.current?.querySelector<HTMLButtonElement>('button')?.focus();
    const away = (e: MouseEvent) => {
      if (!menu.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [open]);
  const onKey = (e: React.KeyboardEvent) => {
    const list = [...(menu.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])];
    const at = list.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      btn.current?.focus();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      list[(at + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length]?.focus();
    } else if (e.key === 'Tab') setOpen(false);
  };
  return (
    <div className="relative">
      <IconButton ref={btn} label={label} aria-haspopup="menu" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
        <MoreVertical className="h-5 w-5" aria-hidden="true" />
      </IconButton>
      {open && (
        <ul ref={menu} id={id} role="menu" aria-label={label} onKeyDown={onKey} className="absolute right-0 z-30 mt-2 min-w-[200px] rounded-2xl border border-line bg-surface p-1.5 shadow-2">
          {items.map((it) => (
            <li key={it.key} role="none">
              <button
                type="button"
                role="menuitem"
                className={`flex min-h-tap w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-medium hover:bg-surface-2 focus-visible:bg-surface-2 ${it.danger ? 'text-danger' : 'text-ink'}`}
                onClick={() => {
                  setOpen(false);
                  it.onSelect();
                }}
              >
                <span aria-hidden="true" className="[&>svg]:h-4 [&>svg]:w-4">
                  {it.icon}
                </span>
                {it.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

/** Plan actions shared by the list card and the plan view (mutations + delete confirmation). */
function usePlanActions(onDeleted?: () => void) {
  const { t } = useMl();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [deleting, setDeleting] = useState<PlanSummary | null>(null);
  const act = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'primary' | 'pause' | 'resume' | 'duplicate' | 'reschedule' }) => planAction(id, action),
    onSuccess: (plan, { action }) => {
      toast(t(`pl.done.${action}`), 'success');
      void qc.invalidateQueries({ queryKey: ['planner'] });
      if (action === 'duplicate') navigate(`/my-learning/planner/${plan.id}`);
    },
    onError: (e: Error) => toast(e.message || t('pl.actionFailed'), 'error'),
  });
  const del = useMutation({
    mutationFn: (id: string) => deletePlan(id),
    onSuccess: () => {
      toast(t('pl.done.delete'), 'success');
      setDeleting(null);
      void qc.invalidateQueries({ queryKey: ['planner'] });
      onDeleted?.();
    },
    onError: (e: Error) => toast(e.message || t('pl.actionFailed'), 'error'),
  });
  const items = (p: PlanSummary, withEdit = true) =>
    [
      withEdit && { key: 'edit', label: t('pl.act.edit'), icon: <Pencil />, onSelect: () => navigate(`/my-learning/planner/${p.id}/edit`) },
      p.saved && !p.primary && { key: 'primary', label: t('pl.act.primary'), icon: <Star />, onSelect: () => act.mutate({ id: p.id, action: 'primary' }) },
      p.status === 'active' && { key: 'pause', label: t('pl.act.pause'), icon: <Pause />, onSelect: () => act.mutate({ id: p.id, action: 'pause' }) },
      p.status === 'paused' && { key: 'resume', label: t('pl.act.resume'), icon: <Play />, onSelect: () => act.mutate({ id: p.id, action: 'resume' }) },
      { key: 'duplicate', label: t('pl.act.duplicate'), icon: <Copy />, onSelect: () => act.mutate({ id: p.id, action: 'duplicate' }) },
      { key: 'delete', label: t('pl.act.delete'), icon: <Trash2 />, danger: true, onSelect: () => setDeleting(p) },
    ].filter(Boolean) as { key: string; label: string; icon: React.ReactNode; onSelect: () => void; danger?: boolean }[];
  const dialog = (
    <ConfirmDialog
      open={!!deleting}
      title={t('pl.deleteTitle', { name: deleting?.name ?? '' })}
      body={t('pl.deleteBody')}
      confirmLabel={t('pl.act.delete')}
      cancelLabel={t('pl.cancel')}
      busy={del.isPending}
      onConfirm={() => deleting && del.mutate(deleting.id)}
      onClose={() => setDeleting(null)}
    />
  );
  return { items, dialog, act };
}

/* ------------------------------------------------------------------ list */

const PlanCard: React.FC<{ plan: PlanSummary; menu: React.ReactNode }> = ({ plan, menu }) => {
  const { t, date, num } = useMl();
  const scope = plan.scopeType === 'syllabus' ? t('pl.scope.syllabus') : plan.scopeType === 'chapters' ? t('pl.scope.chapters', { n: num(plan.chaptersChosen) }) : plan.scopeLabel;
  return (
    <li className={`${CARD} flex flex-col gap-4`}>
      <div className="flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent">
          <CalendarDays className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold text-ink">
            <Link to={`/my-learning/planner/${plan.id}`} className="hover:text-accent">
              {plan.name}
            </Link>
          </h2>
          <p className="mt-0.5 text-sm text-muted">{[plan.course.courseTitle, plan.course.classTitle && t('pl.classN', { n: plan.course.classTitle }), scope].filter(Boolean).join(' · ')}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {plan.primary && <StatusChip tone="accent" icon={<Star />} text={t('pl.primary')} />}
            <StatusChip tone={PLAN_TONE[plan.status]} text={t(`pl.status.${plan.status}`)} />
            <SampleChip show={plan.isSample} />
          </div>
        </div>
        {menu}
      </div>
      <p className="flex items-center gap-2 text-sm text-ink">
        <CalendarDays className="h-4 w-4 text-muted" aria-hidden="true" />
        {t('pl.examOn', { date: date(plan.examDate, { day: 'numeric', month: 'short', year: 'numeric' }) })}
        {plan.status === 'active' && <span className="text-muted">· {t('pl.daysLeft', { n: num(plan.daysLeft) })}</span>}
      </p>
      <div>
        <div className="flex items-center justify-between gap-2 text-sm">
          <span className="font-medium text-ink">{t('pl.itemsDone', { done: num(plan.itemsDone), total: num(plan.itemsTotal) })}</span>
          <span className="tabular text-muted">{num(plan.percent)}%</span>
        </div>
        <ProgressBar percent={plan.percent} label={t('pl.progressLabel')} className="mt-2" />
      </div>
      {plan.chaptersOverflow > 0 && (
        <p className="flex items-center gap-2 text-sm text-warning">
          <AlertTriangle className="h-4 w-4" aria-hidden="true" />
          {t('pl.overflowCount', { n: num(plan.chaptersOverflow) })}
        </p>
      )}
      <div className="mt-auto">
        <ButtonLink to={`/my-learning/planner/${plan.id}`} variant="outline" size="sm">
          {t('pl.open')}
        </ButtonLink>
      </div>
    </li>
  );
};

export const PlannerListPage: React.FC = () => {
  const { t } = useMl();
  const q = useQuery({ queryKey: PLANS, queryFn: () => listPlans(1, 50) });
  const { items, dialog } = usePlanActions();
  const newBtn = (
    <ButtonLink to="/my-learning/planner/new">
      <Plus className="h-4 w-4" aria-hidden="true" />
      {t('pl.new')}
    </ButtonLink>
  );
  return (
    <MyLearningLayout
      title={t('pl.title')}
      subtitle={t('pl.subtitle')}
      actions={
        <>
          {/* MIGRATION-NOTE (audit phase 3): Learning path left the sidebar; it is linked from here and from Courses. */}
          <ButtonLink to="/app/learning-path" variant="outline">
            <Route className="h-4 w-4" aria-hidden="true" />
            {t('pl.learningPath')}
          </ButtonLink>
          {q.data?.items.length ? newBtn : null}
        </>
      }
    >
      {q.isPending ? (
        <ul className="grid gap-4 md:grid-cols-2" aria-busy="true">
          {[0, 1].map((i) => (
            <li key={i} className={CARD}>
              <Skeleton className="h-6 w-1/2" />
              <Skeleton className="mt-3 h-4 w-2/3" />
              <Skeleton className="mt-6 h-2 w-full" />
            </li>
          ))}
        </ul>
      ) : q.isError ? (
        <ErrorState body={t('pl.loadError')} onRetry={() => void q.refetch()} />
      ) : !q.data.items.length ? (
        <EmptyState icon={<CalendarDays className="h-6 w-6" aria-hidden="true" />} title={t('pl.emptyTitle')} body={t('pl.emptyBody')} action={newBtn} />
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {q.data.items.map((p) => (
            <PlanCard key={p.id} plan={p} menu={<ActionsMenu label={`${t('pl.actions')}: ${p.name}`} items={items(p)} />} />
          ))}
        </ul>
      )}
      {dialog}
    </MyLearningLayout>
  );
};

/* ------------------------------------------------------------------ wizard */

type Step = 1 | 2 | 3 | 4;
interface Draft {
  step: Step;
  level: 'school' | 'college';
  name: string;
  input: PlanInput;
}
const emptyInput = (): PlanInput => ({
  examDate: '',
  hoursPerDay: 1.5,
  studyDays: [1, 2, 3, 4, 5, 6],
  courseRef: '',
  classRef: '',
  scopeType: 'syllabus',
  subjectRefs: [],
  chapterRefs: [],
  options: { startToday: false, prioritiseWeak: true, revisionDays: 2, speedFactor: 1 },
});
const draftKey = (id?: string) => `ek-plan-draft${id ? `-${id}` : ''}`;
const readDraft = (id?: string): Draft | null => {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(draftKey(id));
    const d = raw ? (JSON.parse(raw) as Draft) : null;
    return d && d.input && [1, 2, 3, 4].includes(d.step) ? d : null;
  } catch {
    return null;
  }
};

const stepValid = (input: PlanInput, step: Step, today: string) => {
  if (step >= 1 && !(input.courseRef && input.classRef)) return false;
  if (step >= 2 && input.scopeType === 'subjects' && !input.subjectRefs.length) return false;
  if (step >= 2 && input.scopeType === 'chapters' && !input.chapterRefs.length) return false;
  if (step >= 3 && !(input.examDate > today && input.examDate <= addDays(today, 365) && input.studyDays.length)) return false;
  return true;
};

function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = window.setTimeout(() => setV(value), ms);
    return () => window.clearTimeout(id);
  }, [value, ms]);
  return v;
}

const Stepper: React.FC<{ step: Step; canGo: (s: Step) => boolean; go: (s: Step) => void }> = ({ step, canGo, go }) => {
  const { t } = useMl();
  return (
    <nav aria-label={t('pl.w.steps')}>
      <ol className="grid grid-cols-4 gap-2">
        {([1, 2, 3, 4] as Step[]).map((s) => {
          const current = s === step;
          const done = s < step;
          return (
            <li key={s}>
              <button
                type="button"
                disabled={!canGo(s)}
                aria-current={current ? 'step' : undefined}
                onClick={() => go(s)}
                className="flex min-h-tap w-full flex-col items-start gap-1 rounded-2xl px-2 py-2 text-left disabled:cursor-not-allowed disabled:opacity-60 sm:px-3"
              >
                <span className={`h-1.5 w-full rounded-pill ${current || done ? 'bg-accent' : 'bg-line'}`} aria-hidden="true" />
                <span className={`text-xs font-semibold sm:text-sm ${current ? 'text-accent' : 'text-ink'}`}>
                  <span className="sr-only">{t('pl.w.stepOf', { n: s })}: </span>
                  {t(`pl.w.s${s}`)}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
};

/** A big selectable card (radio or checkbox) with 44px+ target. */
const ChoiceCard: React.FC<{
  type: 'radio' | 'checkbox';
  name: string;
  checked: boolean;
  disabled?: boolean;
  onChange: () => void;
  title: React.ReactNode;
  hint?: React.ReactNode;
}> = ({ type, name, checked, disabled, onChange, title, hint }) => (
  <label
    className={`flex min-h-tap cursor-pointer items-start gap-3 rounded-2xl border p-3 transition-colors duration-fast ${
      checked ? 'border-accent bg-accent-soft' : 'border-line bg-surface hover:border-accent'
    } ${disabled ? 'cursor-not-allowed opacity-60' : ''}`}
  >
    <input type={type} name={name} checked={checked} disabled={disabled} onChange={onChange} className="mt-1 h-4 w-4 shrink-0 accent-[var(--ek-accent)]" />
    <span className="min-w-0">
      <span className="block text-sm font-semibold text-ink">{title}</span>
      {hint && <span className="mt-0.5 block text-xs text-muted">{hint}</span>}
    </span>
  </label>
);

const Stepper05: React.FC<{ label: string; value: string; onLess: () => void; onMore: () => void; lessLabel: string; moreLabel: string; canLess: boolean; canMore: boolean }> = ({
  label,
  value,
  onLess,
  onMore,
  lessLabel,
  moreLabel,
  canLess,
  canMore,
}) => (
  <div role="group" aria-label={label}>
    <p className="text-xs font-semibold text-ink">{label}</p>
    <div className="mt-1 flex items-center gap-3">
      <IconButton label={lessLabel} onClick={onLess} disabled={!canLess}>
        <span aria-hidden="true" className="text-lg font-semibold">
          −
        </span>
      </IconButton>
      <output aria-live="polite" className="min-w-24 text-center text-base font-semibold tabular text-ink">
        {value}
      </output>
      <IconButton label={moreLabel} onClick={onMore} disabled={!canMore}>
        <span aria-hidden="true" className="text-lg font-semibold">
          +
        </span>
      </IconButton>
    </div>
  </div>
);

const fixText = (fix: Fix, t: ReturnType<typeof useMl>['t'], date: ReturnType<typeof useMl>['date'], num: ReturnType<typeof useMl>['num'], dur: ReturnType<typeof useMl>['dur']) => {
  const status = fix.effect ? t(`pl.fit.${fix.effect.status}`) : '';
  switch (fix.type) {
    case 'add_hour':
      return {
        title: t('pl.fix.add_hour', { h: num(fix.apply?.hoursPerDay ?? 8, 1) }),
        effect: fix.effect ? t('pl.fix.effectChapters', { s: num(fix.effect.chaptersScheduled), c: num(fix.effect.chaptersChosen), status }) : '',
      };
    case 'fewer_chapters':
      return {
        title: t('pl.fix.fewer_chapters', { n: num(fix.apply?.chapterRefs.length ?? 0) }),
        effect: fix.effect ? t('pl.fix.effectChapters', { s: num(fix.effect.chaptersScheduled), c: num(fix.effect.chaptersChosen), status }) : '',
      };
    case 'move_exam':
      return {
        title: t('pl.fix.move_exam', { date: fix.apply ? date(fix.apply.examDate, { day: 'numeric', month: 'short', year: 'numeric' }) : '—' }),
        effect: fix.effect ? t('pl.fix.effectDays', { n: num(fix.effect.daysLeft), status }) : '',
      };
    case 'watch_faster':
      return {
        title: t('pl.fix.watch_faster', { x: num(fix.apply?.speedFactor ?? 2, 2).replace(/\.?0+$/, '') }),
        effect: fix.effect ? t('pl.fix.effectHours', { h: dur(fix.effect.hoursNeeded * 60), status }) : '',
      };
  }
};

export const PlannerWizardPage: React.FC = () => {
  const { id } = useParams();
  const editing = !!id;
  const { t, date, num, dur } = useMl();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const daysText = useDaysText();
  const today = istToday();
  const restored = useRef(readDraft(id));
  const [draft, setDraft] = useState<Draft>(() => restored.current ?? { step: 1, level: 'school', name: '', input: emptyInput() });
  const [showRestored, setShowRestored] = useState(!!restored.current && !editing);
  const [announce, setAnnounce] = useState('');
  const { input, step } = draft;

  // Editing: start from the plan's current input (once), unless a draft of this edit was kept.
  const existing = useQuery({ queryKey: planKey(id ?? '', ''), queryFn: () => getPlan(id!), enabled: editing });
  const seeded = useRef(!!restored.current);
  useEffect(() => {
    if (!editing || seeded.current || !existing.data) return;
    seeded.current = true;
    setDraft({ step: 3, level: 'school', name: existing.data.name, input: existing.data.input });
  }, [editing, existing.data]);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(draftKey(id), JSON.stringify(draft));
    } catch {
      /* storage full or blocked: the wizard still works */
    }
  }, [draft, id]);

  const set = (patch: Partial<PlanInput>) => setDraft((d) => ({ ...d, input: { ...d.input, ...patch } }));
  const setOpt = (patch: Partial<PlanInput['options']>) => setDraft((d) => ({ ...d, input: { ...d.input, options: { ...d.input.options, ...patch } } }));
  const go = (s: Step) => setDraft((d) => ({ ...d, step: s }));

  const options = useQuery({
    queryKey: ['planner', 'options', input.courseRef, input.classRef],
    queryFn: () => getPlannerOptions({ courseRef: input.courseRef || undefined, classRef: input.courseRef && input.classRef ? input.classRef : undefined }),
    staleTime: 5 * 60_000,
    placeholderData: (prev) => prev,
  });
  const o: PlannerOptions | undefined = options.data;
  const courses = (o?.courses ?? []).filter((c) => c.level === draft.level);
  const course = o?.courses.find((c) => c.courseRef === input.courseRef);
  const cls = o?.classes.find((c) => c.classRef === input.classRef);
  // Level follows the chosen course (an edit may open a college plan).
  useEffect(() => {
    if (course && course.level !== draft.level) setDraft((d) => ({ ...d, level: course.level }));
  }, [course, draft.level]);

  const scopeChapters = useMemo(() => {
    const all = o?.chapters ?? [];
    if (input.scopeType === 'subjects') return all.filter((c) => input.subjectRefs.includes(c.subjectRef));
    if (input.scopeType === 'chapters') return all.filter((c) => input.chapterRefs.includes(c.chapterRef));
    return all;
  }, [o?.chapters, input.scopeType, input.subjectRefs, input.chapterRefs]);
  const workMin = scopeChapters.reduce((n, c) => n + c.minutes.total, 0);

  const readyForPreview = stepValid(input, 3, today);
  const debounced = useDebounced(input, 450);
  const preview = useQuery({
    queryKey: ['planner', 'preview', debounced],
    queryFn: () => previewPlan(debounced),
    enabled: readyForPreview && step >= 3 && stepValid(debounced, 3, today),
    staleTime: 60_000,
    retry: false,
    placeholderData: (prev) => prev,
  });
  const lastStatus = useRef<FitStatus | null>(null);
  useEffect(() => {
    const s = preview.data?.status;
    if (s && s !== lastStatus.current) {
      lastStatus.current = s;
      setAnnounce(t('pl.w.statusNow', { status: t(`pl.fit.${s}`) }));
    }
  }, [preview.data?.status, t]);

  const create = useMutation({
    mutationFn: () => (editing ? updatePlan(id!, { input }) : createPlan(input, draft.name.trim() || undefined)),
    onSuccess: (plan) => {
      window.sessionStorage.removeItem(draftKey(id));
      void qc.invalidateQueries({ queryKey: ['planner'] });
      if (editing) toast(t('pl.w.updated'), 'success');
      navigate(`/my-learning/planner/${plan.id}`, { replace: true });
    },
    onError: (e: Error) => toast(e.message || t('pl.actionFailed'), 'error'),
  });

  const applyFix = (fix: Fix) => {
    if (!fix.apply) return;
    const { title } = fixText(fix, t, date, num, dur);
    if (fix.type === 'watch_faster') setOpt({ speedFactor: fix.apply.speedFactor });
    else set(fix.apply as Partial<PlanInput>);
    setAnnounce(t('pl.fix.applied', { what: title }));
  };

  const canGo = (s: Step) => s === 1 || stepValid(input, (s - 1) as Step, today);
  const valid = stepValid(input, step === 4 ? 3 : step, today);
  const title = editing ? t('pl.w.editTitle') : t('pl.w.newTitle');

  if (editing && existing.isError) {
    return (
      <MyLearningLayout title={title} back={`/my-learning/planner`}>
        <ErrorState body={t('pl.v.notFound')} onRetry={() => void existing.refetch()} />
      </MyLearningLayout>
    );
  }

  const scopeText =
    input.scopeType === 'syllabus'
      ? t('pl.scope.syllabus')
      : input.scopeType === 'subjects'
        ? (o?.subjects ?? []).filter((s) => input.subjectRefs.includes(s.subjectRef)).map((s) => s.title).join(', ') || t('pl.w.notChosen')
        : t('pl.scope.chapters', { n: num(input.chapterRefs.length) });

  return (
    <MyLearningLayout title={title} back={editing ? `/my-learning/planner/${id}` : '/my-learning/planner'} tabs={false}>
      <p className="sr-only" aria-live="polite">
        {announce}
      </p>
      {showRestored && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface-2 px-4 py-3 text-sm text-ink" role="status">
          <span className="flex-1">{t('pl.w.restored')}</span>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              window.sessionStorage.removeItem(draftKey(id));
              setDraft({ step: 1, level: 'school', name: '', input: emptyInput() });
              setShowRestored(false);
            }}
          >
            {t('pl.w.startOver')}
          </Button>
        </div>
      )}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className={`${CARD} space-y-6`}>
          <Stepper step={step} canGo={canGo} go={go} />

          {step === 1 && (
            <section aria-labelledby="pl-s1" className="space-y-5">
              <h2 id="pl-s1" className="text-lg font-semibold text-ink">
                {t('pl.w.s1')}
              </h2>
              <SegmentedToggle
                label={t('pl.w.level')}
                value={draft.level}
                onChange={(level) => setDraft((d) => ({ ...d, level }))}
                options={[
                  { id: 'school', label: t('pl.w.level.school') },
                  { id: 'college', label: t('pl.w.level.college') },
                ]}
              />
              <fieldset>
                <legend className="text-xs font-semibold text-ink">{t('pl.w.course')}</legend>
                {options.isPending ? (
                  <Skeleton className="mt-2 h-14 w-full" />
                ) : courses.length ? (
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    {courses.map((c) => (
                      <ChoiceCard
                        key={c.courseRef}
                        type="radio"
                        name="course"
                        checked={input.courseRef === c.courseRef}
                        onChange={() => set({ courseRef: c.courseRef, classRef: '', subjectRefs: [], chapterRefs: [] })}
                        title={c.title}
                      />
                    ))}
                  </div>
                ) : (
                  <p className="mt-2 text-sm text-muted">{t('pl.w.noCourses')}</p>
                )}
              </fieldset>
              {input.courseRef && (
                <fieldset>
                  <legend className="text-xs font-semibold text-ink">{t('pl.w.class')}</legend>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {(o?.classes ?? []).map((c) => (
                      <label
                        key={c.classRef}
                        className={`inline-flex min-h-tap min-w-tap cursor-pointer items-center gap-2 rounded-pill border px-4 text-sm font-semibold ${
                          input.classRef === c.classRef ? 'border-accent bg-accent text-on-accent' : 'border-line bg-surface text-ink hover:border-accent'
                        } ${c.disabled ? 'cursor-not-allowed opacity-50' : ''}`}
                      >
                        <input
                          type="radio"
                          name="class"
                          className="sr-only"
                          checked={input.classRef === c.classRef}
                          disabled={c.disabled}
                          onChange={() => set({ classRef: c.classRef, subjectRefs: [], chapterRefs: [] })}
                        />
                        {c.title}
                        {c.disabled && <span className="text-xs font-normal">({t('pl.w.noVideos')})</span>}
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}
            </section>
          )}

          {step === 2 && (
            <section aria-labelledby="pl-s2" className="space-y-5">
              <h2 id="pl-s2" className="text-lg font-semibold text-ink">
                {t('pl.w.s2')}
              </h2>
              <fieldset className="grid gap-2 sm:grid-cols-3">
                <legend className="sr-only">{t('pl.w.scope')}</legend>
                {(['syllabus', 'subjects', 'chapters'] as const).map((s) => (
                  <ChoiceCard key={s} type="radio" name="scope" checked={input.scopeType === s} onChange={() => set({ scopeType: s })} title={t(`pl.w.scope.${s}`)} hint={t(`pl.w.scope.${s}Hint`)} />
                ))}
              </fieldset>
              {input.scopeType === 'subjects' && (
                <fieldset className="grid gap-2 sm:grid-cols-2">
                  <legend className="sr-only">{t('pl.w.scope.subjects')}</legend>
                  {(o?.subjects ?? []).map((s) => (
                    <ChoiceCard
                      key={s.subjectRef}
                      type="checkbox"
                      name="subjects"
                      checked={input.subjectRefs.includes(s.subjectRef)}
                      onChange={() =>
                        set({ subjectRefs: input.subjectRefs.includes(s.subjectRef) ? input.subjectRefs.filter((x) => x !== s.subjectRef) : [...input.subjectRefs, s.subjectRef] })
                      }
                      title={s.title}
                      hint={t('pl.w.chapterCount', { n: num(s.chapterCount) })}
                    />
                  ))}
                </fieldset>
              )}
              {input.scopeType === 'chapters' &&
                (o?.subjects ?? []).map((s) => {
                  const list = (o?.chapters ?? []).filter((c) => c.subjectRef === s.subjectRef);
                  const all = list.every((c) => input.chapterRefs.includes(c.chapterRef));
                  return (
                    <fieldset key={s.subjectRef} className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <legend className="text-sm font-semibold uppercase tracking-wide text-muted">{s.title}</legend>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            set({
                              chapterRefs: all
                                ? input.chapterRefs.filter((r) => !list.some((c) => c.chapterRef === r))
                                : [...new Set([...input.chapterRefs, ...list.map((c) => c.chapterRef)])],
                            })
                          }
                        >
                          {all ? t('pl.w.clearAll', { subject: s.title }) : t('pl.w.selectAll', { subject: s.title })}
                        </Button>
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {list.map((c) => (
                          <ChoiceCard
                            key={c.chapterRef}
                            type="checkbox"
                            name="chapters"
                            checked={input.chapterRefs.includes(c.chapterRef)}
                            onChange={() =>
                              set({ chapterRefs: input.chapterRefs.includes(c.chapterRef) ? input.chapterRefs.filter((x) => x !== c.chapterRef) : [...input.chapterRefs, c.chapterRef] })
                            }
                            title={`${c.number !== null ? `${c.number}. ` : ''}${c.title}`}
                            hint={t('pl.w.chapterMeta', { videos: num(c.videoCount), min: dur(c.minutes.total) })}
                          />
                        ))}
                      </div>
                    </fieldset>
                  );
                })}
              {scopeChapters.length > 0 && (
                <p className="flex items-center gap-2 text-sm text-muted">
                  <Clock3 className="h-4 w-4" aria-hidden="true" />
                  {t('pl.w.work', { h: dur(workMin), n: num(scopeChapters.length) })}
                </p>
              )}
            </section>
          )}

          {step === 3 && (
            <section aria-labelledby="pl-s3" className="space-y-6">
              <h2 id="pl-s3" className="text-lg font-semibold text-ink">
                {t('pl.w.s3')}
              </h2>
              <div className="grid gap-6 sm:grid-cols-2">
                <div>
                  <label htmlFor="pl-exam" className="text-xs font-semibold text-ink">
                    {t('pl.w.exam')}
                  </label>
                  <input
                    id="pl-exam"
                    type="date"
                    className={`${FIELD} mt-1`}
                    min={addDays(today, 1)}
                    max={addDays(today, 365)}
                    value={input.examDate}
                    aria-describedby="pl-exam-hint"
                    onChange={(e) => set({ examDate: e.target.value })}
                  />
                  <p id="pl-exam-hint" className="mt-1 text-xs text-muted">
                    {t('pl.w.examHint')}
                  </p>
                </div>
                <Stepper05
                  label={t('pl.w.hours')}
                  value={t('pl.w.hoursValue', { h: num(input.hoursPerDay, 1) })}
                  lessLabel={t('pl.w.less')}
                  moreLabel={t('pl.w.more')}
                  canLess={input.hoursPerDay > 0.5}
                  canMore={input.hoursPerDay < 8}
                  onLess={() => set({ hoursPerDay: Math.max(0.5, input.hoursPerDay - 0.5) })}
                  onMore={() => set({ hoursPerDay: Math.min(8, input.hoursPerDay + 0.5) })}
                />
              </div>
              <fieldset>
                <legend className="text-xs font-semibold text-ink">{t('pl.w.days')}</legend>
                <div className="mt-2 flex flex-wrap gap-2">
                  {[1, 2, 3, 4, 5, 6, 7].map((d) => {
                    const on = input.studyDays.includes(d);
                    return (
                      <button
                        key={d}
                        type="button"
                        aria-pressed={on}
                        onClick={() => set({ studyDays: on ? input.studyDays.filter((x) => x !== d) : [...input.studyDays, d].sort((a, b) => a - b) })}
                        className={`min-h-tap min-w-tap rounded-pill border px-3 text-sm font-semibold ${on ? 'border-accent bg-accent text-on-accent' : 'border-line bg-surface text-ink hover:border-accent'}`}
                      >
                        {date(weekdayDate(d), { weekday: 'short' })}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
              <div className="grid gap-3 sm:grid-cols-2">
                <ChoiceCard type="checkbox" name="startToday" checked={input.options.startToday} onChange={() => setOpt({ startToday: !input.options.startToday })} title={t('pl.w.startToday')} hint={t('pl.w.startTodayHint')} />
                <ChoiceCard type="checkbox" name="weak" checked={input.options.prioritiseWeak} onChange={() => setOpt({ prioritiseWeak: !input.options.prioritiseWeak })} title={t('pl.w.weak')} hint={t('pl.w.weakHint')} />
              </div>
              <div className="grid gap-6 sm:grid-cols-2">
                <Stepper05
                  label={t('pl.w.revision')}
                  value={t('pl.w.revisionValue', { n: num(input.options.revisionDays) })}
                  lessLabel={t('pl.w.fewerRevision')}
                  moreLabel={t('pl.w.moreRevision')}
                  canLess={input.options.revisionDays > 0}
                  canMore={input.options.revisionDays < 7}
                  onLess={() => setOpt({ revisionDays: Math.max(0, input.options.revisionDays - 1) })}
                  onMore={() => setOpt({ revisionDays: Math.min(7, input.options.revisionDays + 1) })}
                />
                <div>
                  <label htmlFor="pl-speed" className="text-xs font-semibold text-ink">
                    {t('pl.w.speed')}
                  </label>
                  <div className="mt-1">
                    <Select
                      id="pl-speed"
                      label={t('pl.w.speed')}
                      value={String(input.options.speedFactor)}
                      onChange={(v) => setOpt({ speedFactor: Number(v) })}
                      options={(o?.limits.speedFactors ?? [1, 1.25, 1.5, 1.75, 2]).map((f): [string, string] => [String(f), t('pl.w.speedValue', { x: String(f) })])}
                    />
                  </div>
                </div>
              </div>
            </section>
          )}

          {step === 4 && (
            <section aria-labelledby="pl-s4" className="space-y-5">
              <h2 id="pl-s4" className="text-lg font-semibold text-ink">
                {t('pl.w.s4')}
              </h2>
              {preview.isError ? (
                <ErrorState body={(preview.error as Error)?.message || t('pl.w.previewError')} onRetry={() => void preview.refetch()} />
              ) : !preview.data ? (
                <Skeleton className="h-32 w-full" />
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-3">
                    <FitChip status={preview.data.status} />
                    <p className="text-sm text-ink">{t(`pl.fitBody.${preview.data.status}`)}</p>
                  </div>
                  <dl aria-label={t('pl.w.numbers')} className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {(
                      [
                        ['pl.w.stat.days', num(preview.data.daysLeft)],
                        ['pl.w.stat.study', num(preview.data.studyDaysAvailable)],
                        ['pl.w.stat.need', dur(preview.data.hoursNeeded * 60)],
                        ['pl.w.stat.have', dur(preview.data.hoursAvailable * 60)],
                        ['pl.w.stat.sessions', num(preview.data.sessionsTotal)],
                        ['pl.w.stat.items', num(preview.data.itemsTotal)],
                      ] as const
                    ).map(([k, v]) => (
                      <div key={k} className="rounded-2xl bg-surface-2 p-3">
                        <dt className="text-xs text-muted">{t(k)}</dt>
                        <dd className="mt-1 text-lg font-semibold tabular text-ink">{v}</dd>
                      </div>
                    ))}
                  </dl>
                  <p className="text-sm text-ink">{t('pl.w.chaptersFit', { s: num(preview.data.chaptersScheduled), c: num(preview.data.chaptersChosen) })}</p>
                  {preview.data.fixes.length > 0 && (
                    <div>
                      <h3 className="text-base font-semibold text-ink">{t('pl.w.fixes')}</h3>
                      <p className="text-sm text-muted">{t('pl.w.fixesHint')}</p>
                      <ul className="mt-3 grid gap-3 sm:grid-cols-2">
                        {preview.data.fixes.map((f) => {
                          const txt = fixText(f, t, date, num, dur);
                          return (
                            <li key={f.type} className="flex flex-col gap-2 rounded-2xl border border-line p-3">
                              <p className="text-sm font-semibold text-ink">{f.apply ? txt.title : t(`pl.fixName.${f.type}`)}</p>
                              {!f.apply && <p className="text-sm text-muted">{t('pl.w.notPossible')}</p>}
                              {f.apply && f.effect && (
                                <p className="flex items-center gap-2 text-sm text-muted">
                                  <span aria-hidden="true" className={`inline-block h-2 w-2 rounded-pill ${f.effect.status === 'not_enough' ? 'bg-danger' : f.effect.status === 'tight' ? 'bg-warning' : 'bg-success'}`} />
                                  {txt.effect}
                                </p>
                              )}
                              <Button variant="outline" size="sm" className="mt-auto self-start" disabled={!f.apply} onClick={() => applyFix(f)} aria-label={f.apply ? `${t('pl.w.use')}: ${txt.title}` : undefined}>
                                {t('pl.w.use')}
                              </Button>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                  {!editing && (
                    <div>
                      <label htmlFor="pl-name" className="text-xs font-semibold text-ink">
                        {t('pl.w.name')}
                      </label>
                      <input
                        id="pl-name"
                        className={`${FIELD} mt-1`}
                        maxLength={60}
                        placeholder={t('pl.w.namePh')}
                        value={draft.name}
                        onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                      />
                    </div>
                  )}
                </>
              )}
            </section>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <Button variant="outline" onClick={() => go(Math.max(1, step - 1) as Step)} disabled={step === 1}>
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              {t('pl.w.back')}
            </Button>
            {step < 4 ? (
              <Button onClick={() => go((step + 1) as Step)} disabled={!valid}>
                {t('pl.w.next')}
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            ) : (
              <Button onClick={() => create.mutate()} isLoading={create.isPending} disabled={!readyForPreview || !preview.data || preview.isFetching}>
                {editing ? t('pl.w.saveChanges') : t('pl.w.create')}
              </Button>
            )}
          </div>
        </div>

        <aside aria-labelledby="pl-sofar" className={`${CARD} lg:sticky lg:top-24`}>
          <h2 id="pl-sofar" className="text-base font-semibold text-ink">
            {t('pl.w.soFar')}
          </h2>
          <dl className="mt-4 space-y-3 text-sm">
            {(
              [
                ['pl.w.s1', course ? `${course.title}${cls ? ` · ${t('pl.classN', { n: cls.title })}` : ''}` : ''],
                ['pl.w.scope', input.courseRef && input.classRef ? scopeText : ''],
                ['pl.w.exam', input.examDate ? `${date(input.examDate, { day: 'numeric', month: 'short', year: 'numeric' })}` : ''],
                ['pl.w.s3', `${t('pl.w.hoursValue', { h: num(input.hoursPerDay, 1) })} · ${input.studyDays.length ? daysText(input.studyDays) : '—'}`],
              ] as const
            ).map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs text-muted">{t(k)}</dt>
                <dd className={`mt-0.5 font-medium ${v ? 'text-ink' : 'text-muted'}`}>{v || t('pl.w.notChosen')}</dd>
              </div>
            ))}
          </dl>
          {readyForPreview && (
            <div className="mt-5 border-t border-line pt-4" aria-busy={preview.isFetching}>
              {preview.data ? (
                <div className="space-y-2">
                  <FitChip status={preview.data.status} />
                  <p className="text-sm text-ink">{t('pl.w.needHave', { need: dur(preview.data.hoursNeeded * 60), have: dur(preview.data.hoursAvailable * 60) })}</p>
                  <p className="text-sm text-muted">{t('pl.w.chaptersFit', { s: num(preview.data.chaptersScheduled), c: num(preview.data.chaptersChosen) })}</p>
                  <p className="text-sm text-muted">{t('pl.w.studyDaysLeft', { n: num(preview.data.studyDaysAvailable), r: num(preview.data.revisionDays) })}</p>
                </div>
              ) : preview.isError ? (
                <p className="text-sm text-danger">{(preview.error as Error)?.message || t('pl.w.previewError')}</p>
              ) : (
                <p className="text-sm text-muted">{t('pl.w.checking')}</p>
              )}
            </div>
          )}
        </aside>
      </div>
    </MyLearningLayout>
  );
};

/* ------------------------------------------------------------------ plan view */

const ItemRow: React.FC<{ planId: string; session: PlanSession; item: PlanItem; onDone: (s: PlanSession, it: PlanItem) => void; busy: boolean }> = ({ planId, session, item, onDone, busy }) => {
  const { t, dur } = useMl();
  const done = item.state === 'done';
  const label = item.type === 'video' ? item.title || t('pl.v.item.video') : t(`pl.v.item.${item.type}`);
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
      <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-pill ${done ? 'bg-success-soft text-success' : 'bg-surface-2 text-muted'}`}>
        {done ? <Check className="h-4 w-4" aria-hidden="true" /> : ITEM_ICON[item.type]}
      </span>
      <div className="min-w-0 flex-1 basis-[calc(100%-3rem)] sm:basis-auto">
        <p className={`text-sm font-medium ${done ? 'text-muted' : 'text-ink'}`}>{label}</p>
        <p className="text-xs text-muted">
          {t(`pl.v.item.${item.type}`)} · {dur(item.minutes)}
          {done && <span className="ml-1 font-semibold text-success">· {t('pl.v.isDone')}</span>}
        </p>
      </div>
      <div className="flex w-full items-center justify-end gap-1 sm:w-auto">
        <ButtonLink to={itemHref(planId, session, item)} variant="ghost" size="sm">
          {item.type === 'video' ? t('pl.v.watch') : t('pl.v.go')}
        </ButtonLink>
        {!done && (
          <Button variant="outline" size="sm" disabled={busy} onClick={() => onDone(session, item)} aria-label={t('pl.v.markDoneOf', { title: label })}>
            {t('pl.v.markDone')}
          </Button>
        )}
      </div>
    </li>
  );
};

const SessionCard: React.FC<{ planId: string; s: PlanSession; onDone: (s: PlanSession, it: PlanItem) => void; busy: boolean }> = ({ planId, s, onDone, busy }) => {
  const { t, num, dur } = useMl();
  const head = s.chapterNumber !== null ? t('pl.v.chapter', { n: num(s.chapterNumber), title: s.chapterTitle }) : s.chapterTitle;
  return (
    <li className="rounded-2xl border border-line p-3 sm:p-4">
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <h4 className="text-sm font-semibold text-ink">{head}</h4>
          <p className="mt-0.5 text-xs text-muted">{t('pl.v.sessionMeta', { subject: s.subjectTitle, min: dur(s.minutes), done: num(s.itemsDone), total: num(s.itemsTotal) })}</p>
        </div>
        {s.kind === 'revision' && <StatusChip tone="neutral" icon={<RotateCcw />} text={t('pl.v.revision')} />}
        {s.done && <StatusChip tone="success" icon={<CheckCircle2 />} text={t('pl.v.dayDone')} />}
      </div>
      <ul className="mt-2 divide-y divide-line">
        {s.items.map((it) => (
          <ItemRow key={it.itemId} planId={planId} session={s} item={it} onDone={onDone} busy={busy} />
        ))}
      </ul>
    </li>
  );
};

export const PlanViewPage: React.FC = () => {
  const { id = '' } = useParams();
  const { t, date, num, dur } = useMl();
  const daysText = useDaysText();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const week = params.get('week') ?? undefined;
  const q = useQuery({ queryKey: planKey(id, week), queryFn: () => getPlan(id, week), placeholderData: (prev) => prev, retry: (n, e) => !(e as { status?: number })?.status && n < 2 });
  const plan = q.data;
  const { items, dialog, act } = usePlanActions(() => navigate('/my-learning/planner', { replace: true }));
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState('');
  useEffect(() => {
    if (plan && !plan.saved) setName((n) => n || plan.name);
  }, [plan]);

  const setUrl = (patch: Record<string, string | undefined>) =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        for (const [k, v] of Object.entries(patch)) {
          if (v) next.set(k, v);
          else next.delete(k);
        }
        return next;
      },
      { replace: true },
    );

  const save = useMutation({
    mutationFn: () => updatePlan(id, { saved: true, name: name.trim() }),
    onSuccess: (p) => {
      qc.setQueryData(planKey(id, week), p);
      void qc.invalidateQueries({ queryKey: ['planner'] });
      toast(t('pl.v.saved'), 'success');
      setNameError('');
    },
    onError: (e: Error & { status?: number }) => setNameError(e.status === 409 ? t('pl.v.nameTaken') : e.message || t('pl.actionFailed')),
  });

  const complete = useMutation({
    mutationFn: ({ s, it }: { s: PlanSession; it: PlanItem }) => completePlanItem(id, s.sessionId, it.itemId),
    onSuccess: (r) => {
      // Patch every cached week of this plan with the server's answer, then refresh in the background.
      qc.setQueriesData<Plan>({ queryKey: ['planner', 'plan', id] }, (old) => {
        if (!old) return old;
        const patchSession = (s: PlanSession): PlanSession =>
          s.sessionId !== r.session.sessionId ? s : { ...s, itemsDone: r.session.itemsDone, done: r.session.done, items: s.items.map((i) => (i.itemId === r.item.itemId ? r.item : i)) };
        return {
          ...old,
          ...r.plan,
          today: { ...old.today, sessions: old.today.sessions.map(patchSession), nextUp: old.today.nextUp && patchSession(old.today.nextUp) },
          week: { ...old.week, days: old.week.days.map((d) => ({ ...d, sessions: d.sessions.map(patchSession), minutesDone: d.sessions.some((s) => s.sessionId === r.session.sessionId) ? d.minutesDone + r.item.minutes : d.minutesDone })) },
        };
      });
      toast(t('pl.v.marked'), 'success');
      void qc.invalidateQueries({ queryKey: ['planner'] });
    },
    onError: (e: Error) => toast(e.message || t('pl.actionFailed'), 'error'),
  });
  const onDone = (s: PlanSession, it: PlanItem) => complete.mutate({ s, it });

  if (q.isPending) {
    return (
      <MyLearningLayout title={t('pl.title')} back="/my-learning/planner">
        <div className={CARD} aria-busy="true">
          <Skeleton className="h-6 w-1/3" />
          <Skeleton className="mt-4 h-24 w-full" />
        </div>
      </MyLearningLayout>
    );
  }
  if (q.isError || !plan) {
    return (
      <MyLearningLayout title={t('pl.title')} back="/my-learning/planner">
        <ErrorState body={t('pl.v.notFound')} onRetry={() => void q.refetch()} />
        <ButtonLink to="/my-learning/planner" variant="outline">
          {t('pl.v.backToPlans')}
        </ButtonLink>
      </MyLearningLayout>
    );
  }

  const todayStr = plan.today.date;
  const inWeek = (d: string) => d >= plan.week.start && d <= plan.week.end;
  const firstWithWork = plan.week.days.find((d) => d.sessions.length)?.date;
  const selected = params.get('day') && inWeek(params.get('day')!) ? params.get('day')! : inWeek(todayStr) ? todayStr : (firstWithWork ?? plan.week.start);
  const day = plan.week.days.find((d) => d.date === selected)!;
  const scope = plan.scopeType === 'syllabus' ? t('pl.scope.syllabus') : plan.scopeType === 'chapters' ? t('pl.scope.chapters', { n: num(plan.chaptersChosen) }) : plan.scopeLabel;
  const nextUp = plan.today.nextUp;
  const nextItem = nextUp?.items.find((i) => i.state === 'todo');
  const todayDone = plan.today.sessions.length > 0 && plan.today.sessions.every((s) => s.done);
  const dayDetail = (d: (typeof plan.week.days)[number]) =>
    d.afterExam ? t('pl.v.dayAfter') : d.beforeStart ? t('pl.v.dayBefore') : d.sessions.length ? dur(d.minutes) : d.rest ? t('pl.v.dayRest') : t('pl.v.dayEmpty');

  return (
    <MyLearningLayout
      title={plan.name}
      subtitle={[plan.course.courseTitle, plan.course.classTitle && t('pl.classN', { n: plan.course.classTitle }), scope].filter(Boolean).join(' · ')}
      back="/my-learning/planner"
      actions={<ActionsMenu label={t('pl.actions')} items={items(plan)} />}
    >
      {!plan.saved && (
        <section aria-labelledby="pl-unsaved" className="rounded-3xl border border-warning bg-warning-soft p-4 sm:p-5">
          <h2 id="pl-unsaved" className="flex items-center gap-2 text-base font-semibold text-ink">
            <AlertTriangle className="h-5 w-5 text-warning" aria-hidden="true" />
            {t('pl.v.unsavedTitle')}
          </h2>
          <p className="mt-1 text-sm text-ink">{t('pl.v.unsavedBody', { date: plan.draftExpiresAt ? date(plan.draftExpiresAt, { day: 'numeric', month: 'short' }) : '' })}</p>
          <form
            className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-start"
            onSubmit={(e) => {
              e.preventDefault();
              const v = name.trim();
              if (v.length < 3 || v.length > 60) return setNameError(t('pl.v.nameLength'));
              save.mutate();
            }}
          >
            <div className="flex-1">
              <label htmlFor="pl-save-name" className="sr-only">
                {t('pl.v.name')}
              </label>
              <input
                id="pl-save-name"
                className={FIELD}
                value={name}
                maxLength={60}
                onChange={(e) => setName(e.target.value)}
                aria-invalid={!!nameError}
                aria-describedby={nameError ? 'pl-save-error' : undefined}
              />
              {nameError && (
                <p id="pl-save-error" role="alert" className="mt-1 text-xs text-danger">
                  {nameError}
                </p>
              )}
            </div>
            <Button type="submit" isLoading={save.isPending}>
              {t('pl.v.save')}
            </Button>
          </form>
        </section>
      )}

      <section aria-label={t('pl.progressLabel')} className={`${CARD} grid gap-5 md:grid-cols-[minmax(0,1fr)_auto] md:items-center`}>
        <div>
          <div className="flex flex-wrap gap-2">
            {plan.primary && <StatusChip tone="accent" icon={<Star />} text={t('pl.primary')} />}
            <StatusChip tone={PLAN_TONE[plan.status]} text={t(`pl.status.${plan.status}`)} />
            <FitChip status={plan.totals.status} />
            <SampleChip show={plan.isSample} />
          </div>
          <p className="mt-3 text-sm text-ink">
            {t('pl.examOn', { date: date(plan.examDate, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) })}
            {plan.status === 'active' && <span className="text-muted"> · {t('pl.daysLeft', { n: num(plan.daysLeft) })}</span>}
          </p>
          <p className="mt-1 text-sm text-muted">{t('pl.v.hoursDays', { h: num(plan.hoursPerDay, 1), days: daysText(plan.studyDays) })}</p>
        </div>
        <div className="md:w-72">
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="font-medium text-ink">{t('pl.sessionsDone', { done: num(plan.sessionsDone), total: num(plan.sessionsTotal) })}</span>
            <span className="tabular text-muted">{num(plan.percent)}%</span>
          </div>
          <ProgressBar percent={plan.percent} label={t('pl.progressLabel')} className="mt-2" />
          <p className="mt-1 text-xs text-muted">{t('pl.itemsDone', { done: num(plan.itemsDone), total: num(plan.itemsTotal) })}</p>
        </div>
      </section>

      {plan.missedItems > 0 && (
        <div role="status" className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface-2 px-4 py-3">
          <RefreshCw className="h-5 w-5 text-accent" aria-hidden="true" />
          <p className="flex-1 text-sm text-ink">{t('pl.v.missed', { n: num(plan.missedItems) })}</p>
          <Button variant="outline" size="sm" isLoading={act.isPending} onClick={() => act.mutate({ id: plan.id, action: 'reschedule' })}>
            {t('pl.v.missedAction')}
          </Button>
        </div>
      )}

      <section aria-labelledby="pl-today" className={CARD}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="pl-today" className="text-lg font-semibold text-ink">
            {t('pl.v.today')} <span className="text-sm font-normal text-muted">· {date(todayStr, { weekday: 'long', day: 'numeric', month: 'short' })}</span>
          </h2>
          {nextUp && nextItem && plan.status === 'active' && (
            <ButtonLink to={itemHref(plan.id, nextUp, nextItem)}>
              <Play className="h-4 w-4" aria-hidden="true" />
              {nextUp.itemsDone ? t('pl.v.continue') : t('pl.v.start')}
            </ButtonLink>
          )}
        </div>
        {nextUp && nextItem && nextUp.date !== todayStr && <p className="mt-1 text-sm text-muted">{t('pl.v.nextUp', { title: nextUp.chapterTitle })}</p>}
        {plan.today.sessions.length ? (
          <>
            {todayDone && (
              <p className="mt-3 flex items-center gap-2 text-sm font-medium text-success">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                {t('pl.v.todayDone')}
              </p>
            )}
            <ul className="mt-4 space-y-3">
              {plan.today.sessions.map((s) => (
                <SessionCard key={s.sessionId} planId={plan.id} s={s} onDone={onDone} busy={complete.isPending} />
              ))}
            </ul>
          </>
        ) : (
          <p className="mt-3 text-sm text-muted">{plan.today.rest ? t('pl.v.todayRest') : t('pl.v.todayNone')}</p>
        )}
      </section>

      <section aria-labelledby="pl-week" className={CARD}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="pl-week" className="text-lg font-semibold text-ink">
            {t('pl.v.week', { date: date(plan.week.start, { day: 'numeric', month: 'short' }) })}
          </h2>
          <div className="flex items-center gap-2">
            <IconButton label={t('pl.v.prevWeek')} disabled={!plan.week.prev} onClick={() => setUrl({ week: plan.week.prev ?? undefined, day: undefined })}>
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            </IconButton>
            {!inWeek(todayStr) && (
              <Button variant="ghost" size="sm" onClick={() => setUrl({ week: undefined, day: undefined })}>
                {t('pl.v.thisWeek')}
              </Button>
            )}
            <IconButton label={t('pl.v.nextWeek')} disabled={!plan.week.next} onClick={() => setUrl({ week: plan.week.next ?? undefined, day: undefined })}>
              <ChevronRight className="h-5 w-5" aria-hidden="true" />
            </IconButton>
          </div>
        </div>
        <ul className="mt-4 grid grid-cols-7 gap-1 sm:gap-2" aria-label={t('pl.v.week', { date: date(plan.week.start, { day: 'numeric', month: 'short' }) })}>
          {plan.week.days.map((d) => {
            const on = d.date === selected;
            const complete = d.sessions.length > 0 && d.sessions.every((s) => s.done);
            const flag = d.date === plan.examDate ? t('pl.v.examDay') : d.revision ? t('pl.v.revision') : d.rest || d.beforeStart || d.afterExam ? t('pl.v.rest') : '';
            return (
              <li key={d.date}>
                <button
                  type="button"
                  aria-pressed={on}
                  aria-label={t('pl.v.dayLabel', { day: date(d.date, { weekday: 'long', day: 'numeric', month: 'short' }), detail: dayDetail(d) })}
                  onClick={() => setUrl({ day: d.date })}
                  className={`flex min-h-[76px] w-full flex-col items-center justify-center gap-0.5 rounded-2xl border px-0.5 py-2 text-center transition-colors duration-fast ${
                    on ? 'border-accent bg-accent-soft' : 'border-line bg-surface hover:border-accent'
                  } ${d.date === todayStr ? 'ring-2 ring-accent ring-offset-1 ring-offset-[var(--ek-surface)]' : ''}`}
                >
                  <span className="text-[11px] font-semibold uppercase text-muted">{date(d.date, { weekday: 'narrow' })}</span>
                  <span className="text-base font-semibold tabular text-ink">{date(d.date, { day: 'numeric' })}</span>
                  {complete ? (
                    <CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />
                  ) : d.sessions.length ? (
                    <span className="hidden text-[11px] tabular text-muted sm:block">{dur(d.minutes)}</span>
                  ) : null}
                  {flag && <span className="truncate text-[10px] text-muted">{flag}</span>}
                  {d.sessions.length > 0 && !complete && <span className="h-1.5 w-1.5 rounded-pill bg-accent sm:hidden" aria-hidden="true" />}
                </button>
              </li>
            );
          })}
        </ul>

        <div className="mt-5" aria-live="polite">
          <h3 className="text-base font-semibold text-ink">
            {date(day.date, { weekday: 'long', day: 'numeric', month: 'long' })}
            {day.sessions.length > 0 && <span className="text-sm font-normal text-muted"> · {dur(day.minutes)}</span>}
          </h3>
          {day.date === todayStr && day.sessions.length ? (
            <p className="mt-2 text-sm text-muted">
              <a href="#pl-today" className="font-semibold text-accent underline-offset-2 hover:underline">
                {t('pl.v.seeToday')}
              </a>
            </p>
          ) : day.sessions.length ? (
            <ul className="mt-3 space-y-3">
              {day.sessions.map((s) => (
                <SessionCard key={s.sessionId} planId={plan.id} s={s} onDone={onDone} busy={complete.isPending} />
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-muted">{dayDetail(day)}</p>
          )}
        </div>
      </section>

      {plan.overflow.length > 0 && (
        <section aria-labelledby="pl-overflow" className={CARD}>
          <h2 id="pl-overflow" className="flex items-center gap-2 text-lg font-semibold text-ink">
            <AlertTriangle className="h-5 w-5 text-warning" aria-hidden="true" />
            {t('pl.v.overflowTitle', { n: num(plan.overflow.length) })}
          </h2>
          <p className="mt-1 text-sm text-muted">{t('pl.v.overflowBody')}</p>
          <ul className="mt-3 divide-y divide-line">
            {plan.overflow.map((c) => (
              <li key={c.chapterRef} className="flex items-center gap-3 py-2 text-sm">
                <BookOpenCheck className="h-4 w-4 text-muted" aria-hidden="true" />
                <span className="text-ink">{c.number !== null ? t('pl.v.chapter', { n: num(c.number), title: c.title }) : c.title}</span>
                <span className="text-muted">· {c.subjectTitle}</span>
              </li>
            ))}
          </ul>
          <ButtonLink to={`/my-learning/planner/${plan.id}/edit`} variant="outline" size="sm" className="mt-3">
            {t('pl.v.adjust')}
          </ButtonLink>
        </section>
      )}
      {dialog}
    </MyLearningLayout>
  );
};

/* ------------------------------------------------------------------ player bar */

/** Shown on the player when it was opened from a plan (?plan=&session=): where you are, what's next, mark done. */
export const PlanSessionBar: React.FC<{ planId: string; sessionId: string; videoId: string }> = ({ planId, sessionId, videoId }) => {
  const { t, num } = useMl();
  const qc = useQueryClient();
  const week = /^(\d{4})(\d{2})(\d{2})-/.exec(sessionId);
  const weekDay = week ? `${week[1]}-${week[2]}-${week[3]}` : undefined;
  const q = useQuery({ queryKey: planKey(planId, weekDay), queryFn: () => getPlan(planId, weekDay), retry: false });
  const session = q.data?.week.days.flatMap((d) => d.sessions).find((s) => s.sessionId === sessionId);
  const done = useMutation({
    mutationFn: (itemId: string) => completePlanItem(planId, sessionId, itemId),
    onSuccess: () => {
      toast(t('pl.v.marked'), 'success');
      void qc.invalidateQueries({ queryKey: ['planner'] });
    },
  });
  if (!q.data || !session) return null;
  const at = session.items.findIndex((i) => i.type === 'video' && i.ref === videoId);
  const current = session.items[at];
  const next = session.items.slice(at + 1).find((i) => i.state === 'todo') ?? session.items.find((i, k) => k !== at && i.state === 'todo');
  const head = session.chapterNumber !== null ? t('pl.v.chapter', { n: num(session.chapterNumber), title: session.chapterTitle }) : session.chapterTitle;
  return (
    <aside aria-label={t('pl.p.bar')} className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface p-3 shadow-1">
      <CalendarDays className="h-5 w-5 shrink-0 text-accent" aria-hidden="true" />
      <div className="min-w-[min(100%,18rem)] flex-1">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">
          {t('pl.p.bar')} · {q.data.name}
        </p>
        <p className="text-sm font-medium text-ink">{t('pl.p.session', { chapter: head, i: num(Math.max(1, at + 1)), n: num(session.itemsTotal) })}</p>
      </div>
      {current && current.state === 'todo' && (
        <Button variant="outline" size="sm" isLoading={done.isPending} onClick={() => done.mutate(current.itemId)}>
          {t('pl.p.markVideo')}
        </Button>
      )}
      {next ? (
        <ButtonLink to={itemHref(planId, session, next)} size="sm" className="max-w-full sm:max-w-[22rem]">
          <span className="truncate">{t('pl.p.nextItem', { title: next.type === 'video' ? next.title : t(`pl.v.item.${next.type}`) })}</span>
        </ButtonLink>
      ) : session.done ? (
        <StatusChip tone="success" icon={<CheckCircle2 />} text={t('pl.p.sessionDone')} />
      ) : null}
      <ButtonLink to={`/my-learning/planner/${planId}?week=${weekDay ?? ''}&day=${weekDay ?? ''}`} variant="ghost" size="sm">
        {t('pl.p.backToPlan')}
      </ButtonLink>
    </aside>
  );
};
