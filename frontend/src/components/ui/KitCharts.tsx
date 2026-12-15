/**
 * Kit pieces for progress screens (parent dashboard). Kept beside Kit.tsx rather than in it so they load
 * with the lazy screens and stay out of the public entry chunk. Callers pass already-translated strings.
 * Charts are HTML/SVG, one series each, coloured from tokens, with a text alternative.
 */
import React, { useEffect, useRef } from 'react';
import { Sparkles, Star } from 'lucide-react';
import { Panel } from './Kit';
import { heatLevel, weekday } from '@/lib/chart';

export const ChildHeader: React.FC<{
  name: string;
  meta: string;
  note: string;
  badge?: string;
  switcher?: React.ReactNode;
}> = ({ name, meta, note, badge, switcher }) => (
  <Panel aria-label={name}>
    <div className="flex flex-wrap items-center gap-4">
      <span aria-hidden="true" className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-accent text-xl font-semibold text-on-accent">
        {name.slice(0, 1).toUpperCase()}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-semibold text-ink [overflow-wrap:anywhere]">{name}</h2>
          {badge && <span className="rounded-pill bg-warning-soft px-3 py-0.5 text-xs font-semibold text-warning">{badge}</span>}
        </div>
        <p className="text-sm text-muted">{meta}</p>
      </div>
      {switcher}
    </div>
    <p className="mt-4 rounded-2xl bg-surface-2 px-4 py-3 text-sm text-muted">{note}</p>
  </Panel>
);

/** Tab strip for URL-backed tabs: the caller maps `value` to the address. Arrows, Home and End move focus and select. */
export const TabsBar: React.FC<{
  label: string;
  tabs: { id: string; label: string }[];
  value: string;
  onSelect: (id: string, viaKeyboard: boolean) => void;
  panelId: string;
}> = ({ label, tabs, value, onSelect, panelId }) => {
  const list = useRef<HTMLDivElement>(null);
  // A deep link can open a tab that is off-screen: scroll the strip (not the page) to show it.
  useEffect(() => {
    const strip = list.current;
    const active = strip?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!strip || !active) return;
    const left = active.offsetLeft - strip.offsetLeft;
    if (left < strip.scrollLeft || left + active.offsetWidth > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = Math.max(0, left - 6);
  }, [value]);
  const onKeyDown = (e: React.KeyboardEvent) => {
    const at = tabs.findIndex((t) => t.id === value);
    const next = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    const target = tabs[(next + tabs.length) % tabs.length];
    onSelect(target.id, true);
    list.current?.querySelector<HTMLButtonElement>(`#tab-${target.id}`)?.focus();
  };
  return (
    <div ref={list} role="tablist" aria-label={label} onKeyDown={onKeyDown} className="flex gap-1 overflow-x-auto rounded-3xl border border-line bg-surface p-1.5 shadow-1">
      {tabs.map((t) => {
        const active = t.id === value;
        return (
          <button
            key={t.id}
            id={`tab-${t.id}`}
            type="button"
            role="tab"
            aria-selected={active}
            aria-controls={panelId}
            tabIndex={active ? 0 : -1}
            onClick={(e) => {
              e.currentTarget.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
              onSelect(t.id, false);
            }}
            className={`min-h-tap flex-1 shrink-0 whitespace-nowrap rounded-2xl px-4 text-sm font-semibold ${active ? 'bg-accent text-on-accent' : 'text-muted hover:bg-surface-2 hover:text-ink'}`}
          >
            {t.label}
          </button>
        );
      })}
    </div>
  );
};

export const StatDelta: React.FC<{ value: number; text: string }> = ({ value, text }) => (
  <p className={`text-xs font-medium ${value > 0 ? 'text-success' : value < 0 ? 'text-warning' : 'text-muted'}`}>
    <span aria-hidden="true">{value > 0 ? '▲ ' : value < 0 ? '▼ ' : '● '}</span>
    {text}
  </p>
);

export const ProgressStat: React.FC<{ icon: React.ReactNode; value: string; label: string; delta?: React.ReactNode; className?: string }> = ({ icon, value, label, delta, className = '' }) => (
  <Panel as="div" className={`flex flex-col gap-1 !p-4 ${className}`}>
    <span aria-hidden="true" className="mb-1 grid h-10 w-10 place-items-center rounded-2xl bg-accent-soft text-accent">
      {icon}
    </span>
    <p className="text-xl font-semibold tabular text-ink">{value}</p>
    <p className="text-sm text-muted">{label}</p>
    {delta}
  </Panel>
);

const Axis: React.FC<{ ticks: number[]; unit?: string }> = ({ ticks, unit = '' }) => {
  const top = ticks[ticks.length - 1];
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0">
      {ticks.map((t) => (
        <div key={t} className="absolute inset-x-0 flex items-center gap-2" style={{ bottom: `${(t / top) * 100}%`, transform: 'translateY(50%)' }}>
          <span className="w-9 shrink-0 text-right text-xs tabular text-muted">
            {t}
            {unit}
          </span>
          <span className="h-px flex-1 bg-line" />
        </div>
      ))}
    </div>
  );
};

/** `value: null` = no data yet (future day); `0` shows the zero label. */
export const BarChart: React.FC<{
  caption: string;
  ticks: number[];
  data: { label: string; value: number | null; text: string }[];
  zeroLabel: string;
}> = ({ caption, ticks, data, zeroLabel }) => {
  const top = ticks[ticks.length - 1];
  return (
    <figure className="pt-6">
      <div className="relative h-56">
        <Axis ticks={ticks} />
        <ul aria-label={caption} className="absolute inset-y-0 left-11 right-0 flex items-end justify-around gap-1">
          {data.map((d) => (
            <li key={d.label} tabIndex={0} aria-label={`${d.label}: ${d.text}`} className="group relative flex h-full flex-1 items-end justify-center rounded-lg">
              {d.value ? (
                <>
                  <span
                    aria-hidden="true"
                    className="w-full max-w-9 rounded-t-md bg-accent-vivid group-hover:opacity-80 motion-safe:transition-[height,opacity] motion-safe:duration-500"
                    style={{ height: `${(d.value / top) * 100}%` }}
                  />
                  <span
                    aria-hidden="true"
                    className="invisible absolute z-10 whitespace-nowrap rounded-lg border border-line bg-surface px-2 py-1 text-xs font-semibold text-ink shadow-1 group-hover:visible group-focus-visible:visible"
                    style={{ bottom: `calc(${(d.value / top) * 100}% + 4px)` }}
                  >
                    {d.text}
                  </span>
                </>
              ) : (
                d.value === 0 && (
                  <span aria-hidden="true" className="pb-1 text-center text-[11px] leading-tight text-muted">
                    {zeroLabel}
                  </span>
                )
              )}
            </li>
          ))}
        </ul>
      </div>
      <div aria-hidden="true" className="ml-11 mt-2 flex justify-around gap-1">
        {data.map((d) => (
          <span key={d.label} className="flex-1 text-center text-xs text-muted">
            {d.label}
          </span>
        ))}
      </div>
    </figure>
  );
};

/** Percent line over equally spaced periods; periods without data leave a gap. */
export const LineChart: React.FC<{
  label: string;
  ticks: number[];
  points: { label: string; value: number | null }[];
  caption: string;
  emptyLabel: string;
}> = ({ label, ticks, points, caption, emptyLabel }) => {
  const top = ticks[ticks.length - 1];
  const x = (i: number) => ((i + 0.5) / points.length) * 100;
  const y = (v: number) => 100 - (v / top) * 100;
  // Consecutive points with data are joined; a missing period breaks the line.
  const path = points
    .map((p, i) => (p.value === null ? '' : `${i === 0 || points[i - 1].value === null ? 'M' : 'L'}${x(i)} ${y(p.value)}`))
    .join(' ');
  return (
    <figure className="pt-6">
      <div className="relative h-56">
        <Axis ticks={ticks} unit="%" />
        <div className="absolute inset-y-0 left-11 right-0">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-0 h-full w-full overflow-visible">
            <path d={path} fill="none" stroke="var(--ek-accent)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
          </svg>
          <ul aria-label={label}>
            {points.map((p, i) =>
              p.value === null ? (
                <li key={p.label} className="sr-only">
                  {p.label}: {emptyLabel}
                </li>
              ) : (
                <li
                  key={p.label}
                  tabIndex={0}
                  aria-label={`${p.label}: ${p.value}%`}
                  className="absolute grid h-8 w-8 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full"
                  style={{ left: `${x(i)}%`, top: `${y(p.value)}%` }}
                >
                  <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-accent ring-2 ring-surface" />
                  <span aria-hidden="true" className="absolute bottom-full text-xs font-semibold tabular text-ink">
                    {p.value}%
                  </span>
                </li>
              ),
            )}
          </ul>
        </div>
      </div>
      <div aria-hidden="true" className="ml-11 mt-2 flex">
        {points.map((p) => (
          <span key={p.label} className="flex-1 text-center text-xs text-muted">
            {p.label}
          </span>
        ))}
      </div>
      <figcaption className="mt-3 text-sm text-muted">{caption}</figcaption>
    </figure>
  );
};

const Bar: React.FC<{ percent: number; label: string; muted?: boolean }> = ({ percent, label, muted }) => (
  <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="h-2 w-full overflow-hidden rounded-pill bg-surface-2">
    <div className={`h-full rounded-pill ${muted ? 'bg-muted/50' : 'bg-accent-vivid'}`} style={{ width: `${percent}%` }} />
  </div>
);

export const ProgressRow: React.FC<{ title: string; eyebrow?: string; percent: number; aside?: React.ReactNode; muted?: boolean }> = ({ title, eyebrow, percent, aside, muted }) => (
  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
    <div className="min-w-0 flex-1 basis-48">
      <p className="text-sm font-medium text-ink">{title}</p>
      {eyebrow && <p className="eyebrow">{eyebrow}</p>}
    </div>
    <div className="flex flex-1 basis-40 items-center gap-3">
      <Bar percent={percent} label={title} muted={muted} />
      <span className="w-10 text-right text-sm font-semibold tabular text-ink">{percent}%</span>
    </div>
    {aside}
  </div>
);

export const ComparisonBar = ProgressRow;

/** Mastery in words first; the stars only repeat it. */
export const MasteryBadge: React.FC<{ stars: 0 | 1 | 2 | 3; text: string }> = ({ stars, text }) => {
  const tone = stars === 3 ? 'bg-success-soft text-success' : stars === 2 ? 'bg-indigo-soft text-indigo' : stars === 1 ? 'bg-warning-soft text-warning' : 'bg-surface-2 text-muted';
  return (
    <span className={`inline-flex min-w-44 items-center justify-between gap-2 rounded-pill px-3 py-1 text-xs font-semibold ${tone}`}>
      {text}
      <span aria-hidden="true" className="flex">
        {[1, 2, 3].map((i) => (
          <Star key={i} className={`h-3 w-3 ${i <= stars ? 'fill-current' : 'opacity-40'}`} />
        ))}
      </span>
    </span>
  );
};

const HEAT = ['bg-surface-2 text-muted', 'bg-accent-soft text-ink', 'bg-accent/40 text-ink', 'bg-accent text-on-accent'];

/** One cell per day in weekday columns. Each cell carries its own text; a hidden list repeats the active days. */
export const CalendarHeatmap: React.FC<{
  days: { day: string; text: string; minutes: number }[];
  weekdays: string[];
  legend: string[];
  listLabel: string;
}> = ({ days, weekdays, legend, listLabel }) => (
  <div>
    <div className="grid w-fit grid-cols-7 gap-1.5">
      {weekdays.map((w) => (
        <span key={w} aria-hidden="true" className="text-center text-xs text-muted">
          {w}
        </span>
      ))}
      {days.length > 0 && Array.from({ length: weekday(days[0].day) }, (_, i) => <span key={`pad-${i}`} aria-hidden="true" />)}
      {days.map((d) => (
        <span
          key={d.day}
          role="img"
          aria-label={d.text}
          title={d.text}
          className={`grid h-9 w-9 place-items-center rounded-lg border border-line text-xs tabular sm:h-10 sm:w-10 ${HEAT[heatLevel(d.minutes)]}`}
        >
          {Number(d.day.slice(8))}
        </span>
      ))}
    </div>
    <ul aria-hidden="true" className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
      {legend.map((text, i) => (
        <li key={text} className="flex items-center gap-1.5 text-xs text-muted">
          <span className={`h-3.5 w-3.5 rounded border border-line ${HEAT[i]}`} />
          {text}
        </li>
      ))}
    </ul>
    <ul className="sr-only" aria-label={listLabel}>
      {days.filter((d) => d.minutes > 0).map((d) => (
        <li key={d.day}>{d.text}</li>
      ))}
    </ul>
  </div>
);

export const DigestSection: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section className="border-b border-line py-4 last:border-0">
    <h3 className="eyebrow">{title}</h3>
    <p className="mt-1.5 text-sm leading-relaxed text-ink">{children}</p>
  </section>
);

export const AiSummaryCard: React.FC<{ title: string; subtitle: string; children: React.ReactNode; footer: React.ReactNode }> = ({ title, subtitle, children, footer }) => (
  <Panel className="!p-0 overflow-hidden" aria-label={title}>
    <div className="flex items-center gap-3 border-b border-line bg-accent-soft px-4 py-4 sm:px-6">
      <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-accent text-on-accent">
        <Sparkles className="h-5 w-5" />
      </span>
      <div>
        <h2 className="text-base font-semibold text-ink">{title}</h2>
        <p className="text-sm text-muted">{subtitle}</p>
      </div>
    </div>
    <div className="px-4 sm:px-6">{children}</div>
    <div className="border-t border-line bg-surface-2 px-4 py-4 sm:px-6">{footer}</div>
  </Panel>
);
