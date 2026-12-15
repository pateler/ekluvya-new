/**
 * Kit pieces added for the teacher dashboard. Like KitCharts they sit beside Kit.tsx so they load with
 * the lazy screens, not the public entry chunk. Callers pass already-translated strings.
 */
import React from 'react';
import { CircleCheck, Search, Star, TriangleAlert } from 'lucide-react';
import { Button } from './Button';
import { FIELD } from './Kit';
import { Modal } from './Modal';

/** Text and icon plus a soft token colour: never colour alone. */
export const StatusBadge: React.FC<{ tone: 'excelling' | 'on_track' | 'attention' | 'neutral'; text: string }> = ({ tone, text }) => {
  const Icon = tone === 'excelling' ? Star : tone === 'attention' ? TriangleAlert : CircleCheck;
  const colour = {
    excelling: 'bg-success-soft text-success',
    on_track: 'bg-accent-soft text-ink',
    attention: 'bg-danger-soft text-danger',
    neutral: 'bg-surface-2 text-muted',
  }[tone];
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-pill px-2.5 py-1 text-xs font-semibold ${colour}`}>
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {text}
    </span>
  );
};

export const FilterBar: React.FC<{
  search: string;
  onSearch: (value: string) => void;
  searchLabel: string;
  children?: React.ReactNode;
}> = ({ search, onSearch, searchLabel, children }) => (
  <>
    <div className="relative min-w-[12rem] flex-1 basis-full sm:basis-0">
      <Search aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
      <input type="search" value={search} onChange={(e) => onSearch(e.target.value)} placeholder={searchLabel} aria-label={searchLabel} className={`${FIELD} !pl-11`} />
    </div>
    {children}
  </>
);

export const Select: React.FC<
  Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'onChange'> & { label: string; options: [string, string][]; onChange: (value: string) => void }
> = ({ label, options, onChange, className = '', ...rest }) => (
  <select aria-label={label} onChange={(e) => onChange(e.target.value)} className={`${FIELD} !w-auto max-w-full ${className}`} {...rest}>
    {options.map(([value, text]) => (
      <option key={value} value={value}>
        {text}
      </option>
    ))}
  </select>
);

/** One bar per row with the class average as a tick; both values are written out. */
export const MarkerBar: React.FC<{ title: string; value: number; marker: number | null; text: string; markerLabel: string }> = ({
  title,
  value,
  marker,
  text,
  markerLabel,
}) => (
  <div>
    <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-2 text-sm">
      <span className="font-semibold text-ink">{title}</span>
      <span className="tabular text-muted">{text}</span>
    </div>
    <div className="relative py-1">
      <div role="progressbar" aria-label={title} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value} aria-valuetext={text} className="h-2.5 overflow-hidden rounded-pill bg-surface-2">
        <div className="h-full rounded-pill bg-accent-vivid motion-safe:transition-[width] motion-safe:duration-500" style={{ width: `${value}%` }} />
      </div>
      {marker !== null && <span role="img" aria-label={markerLabel} className="absolute inset-y-0 w-0.5 -translate-x-1/2 rounded bg-ink" style={{ left: `${marker}%` }} />}
    </div>
  </div>
);

export const Timeline: React.FC<{ label: string; items: { key: string; icon: React.ReactNode; title: string; meta: string }[] }> = ({ label, items }) => (
  <ol aria-label={label} className="space-y-3">
    {items.map((item) => (
      <li key={item.key} className="flex gap-3">
        <span aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-accent-soft text-accent">
          {item.icon}
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink">{item.title}</p>
          <p className="text-xs text-muted">{item.meta}</p>
        </div>
      </li>
    ))}
  </ol>
);

export const PriorityList: React.FC<{ label: string; items: { key: string; title: React.ReactNode; detail: string }[] }> = ({ label, items }) => (
  <ol aria-label={label} className="space-y-2">
    {items.map((item, i) => (
      <li key={item.key} className="flex gap-3 text-sm">
        <span aria-hidden="true" className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-surface-2 text-xs font-semibold tabular text-ink">
          {i + 1}
        </span>
        <p className="min-w-0 text-ink">
          <span className="font-semibold">{item.title}</span> · {item.detail}
        </p>
      </li>
    ))}
  </ol>
);

export const ConfirmDialog: React.FC<{
  open: boolean;
  title: string;
  body?: string;
  confirmLabel: string;
  cancelLabel: string;
  busy?: boolean;
  disabled?: boolean;
  onConfirm: () => void;
  onClose: () => void;
  children?: React.ReactNode;
}> = ({ open, title, body, confirmLabel, cancelLabel, busy, disabled, onConfirm, onClose, children }) => (
  <Modal
    open={open}
    onClose={onClose}
    size="sm"
    title={title}
    description={body}
    footer={
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          {cancelLabel}
        </Button>
        <Button onClick={onConfirm} isLoading={busy} disabled={disabled}>
          {confirmLabel}
        </Button>
      </div>
    }
  >
    {children}
  </Modal>
);

export const TextArea: React.FC<React.TextareaHTMLAttributes<HTMLTextAreaElement>> = ({ className = '', ...rest }) => (
  <textarea className={`${FIELD} !min-h-24 py-3 ${className}`} {...rest} />
);
