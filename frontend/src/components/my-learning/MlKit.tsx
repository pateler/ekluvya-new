/**
 * My Learning building blocks (content column only; AppFrame owns sidebar/header/footer).
 * Tokens only, 44px targets, text + icon + colour for every status, reduced-motion safe (transitions via tokens).
 */
import React, { useRef } from 'react';
import { Helmet } from 'react-helmet-async';
import { Link, useLocation } from 'react-router';
import { CheckCircle2, Clock3, FileText, Play, Sparkles } from 'lucide-react';
import { RoleGuard } from '@/auth/RoleGuard';
import { PageHeader, PANEL } from '@/components/ui/Kit';
import { ProgressRing } from '@/components/ui/ProgressRing';
import { ButtonLink } from '@/components/ui/Button';
import { formatDuration, VideoCard } from '@/components/ui/VideoCard';
import { useT } from '@/i18n';
import { useMl } from '@/i18n/myLearning';
import { MY_LEARNING_LINKS, isActive } from '@/layouts/navConfig';
import { watchHref, type ChapterRow, type NoteItem, type ResumeVideo } from '@/api/myLearning';

export const CARD = PANEL;

/** Secondary strip with the same seven destinations as the sidebar group (links, so the URL is the state). */
export const SectionTabs: React.FC = () => {
  const { t } = useT();
  const { t: tm } = useMl();
  const { pathname, hash } = useLocation();
  return (
    <nav aria-label={tm('ml.sectionNav')} className="mt-5">
      <ul className="flex gap-1 overflow-x-auto rounded-3xl border border-line bg-surface p-1.5 shadow-1">
        {MY_LEARNING_LINKS.map((l) => {
          const active = isActive(pathname, hash, l) || (l.to === '/my-learning/planner' && pathname.startsWith('/my-learning/planner'));
          return (
            <li key={l.to} className="shrink-0">
              <Link
                to={l.to}
                aria-current={active ? 'page' : undefined}
                className={`flex min-h-tap items-center whitespace-nowrap rounded-2xl px-4 text-sm font-semibold ${active ? 'bg-accent text-on-accent' : 'text-muted hover:bg-surface-2 hover:text-ink'}`}
              >
                {t(l.label)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
};

/** Page frame for every My Learning screen: student guard, noindex head, one h1, section tabs. */
export const MyLearningLayout: React.FC<{
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  back?: string;
  tabs?: boolean;
  children: React.ReactNode;
}> = ({ title, subtitle, actions, back, tabs = true, children }) => {
  const { t } = useMl();
  return (
    <RoleGuard roles={['student']}>
      <Helmet>
        <title>{`${title} | ${t('ml.section')} | Ekluvya`}</title>
        <meta name="robots" content="noindex" />
      </Helmet>
      <div className="mx-auto w-full max-w-[1400px] px-4 pb-10 pt-4 lg:px-6 ek-enter">
        <PageHeader eyebrow={t('ml.section')} title={title} subtitle={subtitle} actions={actions} back={back} />
        {tabs && <SectionTabs />}
        <div className="mt-6 space-y-6">{children}</div>
      </div>
    </RoleGuard>
  );
};

/** Section title row inside a page (h2), with optional trailing link/actions. */
export const SectionHeader: React.FC<{ id: string; title: string; meta?: React.ReactNode; actions?: React.ReactNode }> = ({ id, title, meta, actions }) => (
  <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
    <h2 id={id} className="text-lg font-semibold text-ink">
      {title}
    </h2>
    {meta && <span className="text-sm text-muted">{meta}</span>}
    {actions && <div className="ml-auto flex flex-wrap items-center gap-2">{actions}</div>}
  </div>
);

export const SampleChip: React.FC<{ show?: boolean }> = ({ show }) => {
  const { t } = useMl();
  return show ? <span className="rounded-pill bg-warning-soft px-2.5 py-0.5 text-xs font-semibold text-warning">{t('ml.sample')}</span> : null;
};

export type Tone = 'success' | 'warning' | 'danger' | 'neutral' | 'accent';
const TONES: Record<Tone, string> = {
  success: 'bg-success-soft text-success',
  warning: 'bg-warning-soft text-warning',
  danger: 'bg-danger-soft text-danger',
  neutral: 'bg-surface-2 text-muted',
  accent: 'bg-accent-soft text-accent',
};
/** Status = icon + text + colour (never colour alone). */
export const StatusChip: React.FC<{ tone: Tone; icon?: React.ReactNode; text: string; className?: string }> = ({ tone, icon, text, className = '' }) => (
  <span className={`inline-flex items-center gap-1.5 rounded-pill px-3 py-1 text-xs font-semibold ${TONES[tone]} ${className}`}>
    {icon && (
      <span aria-hidden="true" className="inline-flex [&>svg]:h-3.5 [&>svg]:w-3.5">
        {icon}
      </span>
    )}
    {text}
  </span>
);

/** Daily goal ring: "0/5" in the middle, a sentence for screen readers. */
export const GoalRing: React.FC<{ done: number; goal: number; size?: number }> = ({ done, goal, size = 88 }) => {
  const { t } = useMl();
  return (
    <ProgressRing percent={(Math.min(done, goal) / Math.max(1, goal)) * 100} size={size} strokeWidth={size > 70 ? 8 : 6} label={t('ml.p.goalRing', { done, goal })} tone={done >= goal ? 'success' : 'accent'}>
      <span className="text-base font-semibold">
        {done}/{goal}
      </span>
    </ProgressRing>
  );
};

/** Radio group of goal values; arrows move and select (saved by the caller). */
export const GoalChips: React.FC<{ values: number[]; value: number; onChange: (v: number) => void; label: string; busy?: boolean }> = ({ values, value, onChange, label, busy }) => {
  const { t } = useMl();
  const group = useRef<HTMLDivElement>(null);
  const onKeyDown = (e: React.KeyboardEvent) => {
    const at = values.indexOf(value);
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = values[(at + step + values.length) % values.length];
    onChange(next);
    group.current?.querySelector<HTMLButtonElement>(`[data-value="${next}"]`)?.focus();
  };
  return (
    <div ref={group} role="radiogroup" aria-label={label} aria-busy={busy || undefined} onKeyDown={onKeyDown} className="flex flex-wrap gap-2">
      {values.map((v) => {
        const on = v === value;
        return (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={t('ml.p.goalOption', { n: v })}
            tabIndex={on ? 0 : -1}
            data-value={v}
            onClick={() => onChange(v)}
            className={`h-11 min-w-11 rounded-pill border px-3 text-sm font-semibold tabular transition-colors duration-fast ${on ? 'border-accent bg-accent text-on-accent' : 'border-line bg-surface text-ink hover:border-accent hover:text-accent'}`}
          >
            {v}
          </button>
        );
      })}
    </div>
  );
};

const reasonKey = { paused: 'ml.p.reason.paused', plan: 'ml.p.reason.plan', weak: 'ml.p.reason.weak', next: 'ml.p.reason.next' } as const;

/** The one recommended video with its reason. */
export const NextBestCard: React.FC<{ item: (ResumeVideo & { reason: keyof typeof reasonKey; reasonTopic: string | null }) | null }> = ({ item }) => {
  const { t, dur } = useMl();
  if (!item) {
    return (
      <div className="rounded-3xl border border-dashed border-line bg-surface-2 p-4 text-sm text-muted">
        <p className="eyebrow">{t('ml.p.nextBest')}</p>
        <p className="mt-1">{t('ml.p.noNext')}</p>
      </div>
    );
  }
  const meta = [item.chapterTitle, item.subjectTitle, item.durationSec ? dur(item.durationSec / 60) : null].filter(Boolean).join(' · ');
  return (
    <div className="flex flex-col gap-3 rounded-3xl border border-line bg-surface-2 p-4 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <p className="eyebrow">{t('ml.p.nextBest')}</p>
        <p className="mt-1 line-clamp-2 font-semibold text-ink">{item.title}</p>
        <p className="mt-0.5 truncate text-sm text-muted">{meta}</p>
        <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-medium text-accent">
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          {t(reasonKey[item.reason], { topic: item.reasonTopic ?? '' })}
        </p>
      </div>
      <ButtonLink to={watchHref(item, item.resumePositionSec)} className="shrink-0">
        <Play className="h-4 w-4" aria-hidden="true" />
        {item.resumePositionSec > 0 ? t('ml.p.continue') : t('ml.p.start')}
      </ButtonLink>
    </div>
  );
};

/** Continue-watching card: progress bar + "Resume at 3:20" (never a "Watched" badge on an unfinished video). */
export const ResumeVideoCard: React.FC<{ v: ResumeVideo; children?: React.ReactNode }> = ({ v, children }) => {
  const { t } = useMl();
  return (
    <div>
      <VideoCard
        video={{
          id: v.contentRef,
          title: v.title,
          durationSec: v.durationSec,
          progressPct: v.completed ? 100 : Math.max(v.percent, v.resumePositionSec > 0 ? 2 : 0),
          completed: v.completed,
          provider: v.provider ?? undefined,
          href: watchHref(v, v.completed ? 0 : v.resumePositionSec),
        }}
      />
      {(v.completed || v.resumePositionSec > 0) && (
        <p className="mt-1 flex items-center gap-1.5 text-xs text-muted">
          <Clock3 className="h-3.5 w-3.5" aria-hidden="true" />
          {v.completed ? t('ml.p.state.completed') : t('ml.p.resumeAt', { time: formatDuration(v.resumePositionSec) })}
        </p>
      )}
      {children}
    </div>
  );
};

/** Chapter completion row: ring, "4. Exponents and Powers", "Mathematics · 4 of 6 videos" or "Not started". */
export const ChapterCompletionRow: React.FC<{ row: ChapterRow }> = ({ row }) => {
  const { t } = useMl();
  const done = row.state === 'completed';
  const status =
    row.state === 'not_started' ? t('ml.p.state.not_started') : row.videosTotal ? t('ml.p.videosOf', { done: row.videosDone, total: row.videosTotal }) : t('ml.p.noVideos');
  return (
    <li className="flex items-center gap-4 rounded-2xl border border-line bg-surface p-3 sm:p-4">
      <ProgressRing percent={row.percent} size={52} strokeWidth={5} tone={done ? 'success' : 'accent'} label={t('ml.p.ringLabel', { n: row.percent })} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium text-ink">
          {row.number !== null ? `${row.number}. ` : ''}
          {row.title}
        </p>
        <p className="mt-0.5 text-sm text-muted">{[row.subjectTitle, status].filter(Boolean).join(' · ')}</p>
      </div>
      {done && (
        <span className="hidden shrink-0 sm:block">
          <StatusChip tone="success" icon={<CheckCircle2 />} text={t('ml.p.state.completed')} />
        </span>
      )}
    </li>
  );
};

/** Two-way toggle with counts (Videos 3 / Notes 2); a radio group so arrows switch. */
export const SegmentedToggle = <T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { id: T; label: string; count?: number; icon?: React.ReactNode }[];
  value: T;
  onChange: (id: T) => void;
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const at = options.findIndex((o) => o.id === value);
    const next = options[(at + step + options.length) % options.length].id;
    onChange(next);
    ref.current?.querySelector<HTMLButtonElement>(`[data-id="${next}"]`)?.focus();
  };
  return (
    <div ref={ref} role="radiogroup" aria-label={label} onKeyDown={onKeyDown} className="inline-flex rounded-pill border border-line bg-surface p-1">
      {options.map((o) => {
        const on = o.id === value;
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            data-id={o.id}
            onClick={() => onChange(o.id)}
            className={`inline-flex min-h-tap items-center gap-2 rounded-pill px-4 text-sm font-semibold ${on ? 'bg-accent text-on-accent' : 'text-muted hover:text-ink'}`}
          >
            {o.icon && <span aria-hidden="true">{o.icon}</span>}
            {o.label}
            {o.count !== undefined && <span className={`tabular ${on ? 'opacity-90' : 'text-muted'}`}>{o.count}</span>}
          </button>
        );
      })}
    </div>
  );
};

/**
 * Note text, rendered as TEXT (React escapes it; never innerHTML). Math written as a^m, x_1 or a^(m+n) shows the
 * exponent / index raised or lowered for reading; the characters stay in the DOM for copy and screen readers.
 */
export const MathText: React.FC<{ text: string; className?: string }> = ({ text, className }) => {
  const parts: React.ReactNode[] = [];
  const re = /([\^_])(\([^()]{1,24}\)|[A-Za-z0-9+-]{1,6})/g;
  let last = 0;
  let k = 0;
  for (const m of text.matchAll(re)) {
    const at = m.index ?? 0;
    if (at > last) parts.push(text.slice(last, at));
    const body = m[2].replace(/^\((.*)\)$/, '$1');
    parts.push(
      m[1] === '^' ? (
        <sup key={k++} className="text-[0.75em]">
          <span className="sr-only">^</span>
          {body}
        </sup>
      ) : (
        <sub key={k++} className="text-[0.75em]">
          <span className="sr-only">_</span>
          {body}
        </sub>
      ),
    );
    last = at + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <span className={className}>{parts}</span>;
};

export const NoteCard: React.FC<{ note: NoteItem; select?: React.ReactNode; actions: React.ReactNode }> = ({ note, select, actions }) => {
  const { t } = useMl();
  const meta = [note.chapterTitle, note.subjectTitle].filter(Boolean).join(' · ');
  return (
    <li className="flex gap-3 rounded-3xl border border-line bg-surface p-4 shadow-1">
      {select}
      <span aria-hidden="true" className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent">
        <FileText className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1">
        <h3 className="font-semibold text-ink">
          <MathText text={note.title} />
        </h3>
        {meta && <p className="mt-0.5 text-sm text-muted">{meta}</p>}
        {note.excerpt && (
          <p className="mt-1.5 line-clamp-3 text-sm text-ink/90">
            <MathText text={note.excerpt} />
          </p>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Link
            to={watchHref({ contentRef: note.contentRef }, note.timestampSec)}
            className="inline-flex min-h-tap items-center gap-1.5 rounded-pill bg-accent-soft px-3 text-xs font-semibold text-accent hover:bg-accent hover:text-on-accent"
            aria-label={`${t('ml.l.jumpTo', { time: formatDuration(note.timestampSec) })}${note.videoTitle ? `, ${t('ml.l.noteFrom', { video: note.videoTitle })}` : ''}`}
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            {formatDuration(note.timestampSec)}
          </Link>
          {note.videoTitle && <span className="truncate text-xs text-muted">{t('ml.l.noteFrom', { video: note.videoTitle })}</span>}
          <SampleChip show={note.isSample} />
          <div className="ml-auto flex items-center gap-1">{actions}</div>
        </div>
      </div>
    </li>
  );
};
