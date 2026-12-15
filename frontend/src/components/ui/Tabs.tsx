import React, { useRef } from 'react';

export interface TabItem<T extends string = string> {
  id: T;
  label: React.ReactNode;
  icon?: React.ReactNode;
  count?: number;
}

interface TabsProps<T extends string> {
  items: TabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  label: string;
  /** "underline" = subject tabs in the spec; "segment" = compact pill group. */
  variant?: 'underline' | 'segment';
  className?: string;
  idPrefix?: string;
}

/** WAI-ARIA tabs with roving tabindex (Left/Right/Home/End). Panels use id `${idPrefix}-panel-${id}`. */
export function Tabs<T extends string>({ items, value, onChange, label, variant = 'underline', className = '', idPrefix = 'tab' }: TabsProps<T>) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: React.KeyboardEvent, index: number) => {
    let next: number;
    if (e.key === 'ArrowRight') next = (index + 1) % items.length;
    else if (e.key === 'ArrowLeft') next = (index - 1 + items.length) % items.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = items.length - 1;
    else return;
    e.preventDefault();
    refs.current[next]?.focus();
    onChange(items[next].id);
  };

  return (
    <div
      role="tablist"
      aria-label={label}
      className={`no-scrollbar flex overflow-x-auto ${variant === 'segment' ? 'gap-1 rounded-pill border border-line bg-surface p-1' : 'gap-2 sm:gap-6'} ${className}`}
    >
      {items.map((item, index) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            ref={(el) => {
              refs.current[index] = el;
            }}
            id={`${idPrefix}-${item.id}`}
            role="tab"
            type="button"
            aria-selected={active}
            aria-controls={`${idPrefix}-panel-${item.id}`}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(item.id)}
            onKeyDown={(e) => onKey(e, index)}
            className={
              variant === 'segment'
                ? `min-h-[40px] shrink-0 rounded-pill px-4 text-sm font-medium transition-colors duration-fast ${active ? 'bg-accent-soft text-accent' : 'text-muted hover:text-ink'}`
                : `group relative flex min-h-tap shrink-0 flex-col items-center gap-1 px-3 pb-2 pt-1 text-sm font-medium transition-colors duration-fast ${active ? 'text-accent' : 'text-muted hover:text-ink'}`
            }
          >
            {item.icon && <span className="flex h-8 items-center" aria-hidden="true">{item.icon}</span>}
            <span className="flex items-center gap-1.5">
              {item.label}
              {item.count !== undefined && <span className="rounded-pill bg-surface-2 px-1.5 text-xs text-muted tabular">{item.count}</span>}
            </span>
            {variant === 'underline' && (
              <span
                aria-hidden="true"
                className={`absolute inset-x-1 bottom-0 h-0.5 rounded-pill transition-colors duration-fast ${active ? 'bg-accent' : 'bg-transparent'}`}
              />
            )}
          </button>
        );
      })}
    </div>
  );
}

export interface PillOption<T extends string = string> {
  id: T;
  label: string;
}

/** Single-select filter pills (provider filter). Scrolls horizontally on mobile. */
export function Pills<T extends string>({
  options,
  value,
  onChange,
  label,
  className = '',
}: {
  options: PillOption<T>[];
  value: T;
  onChange: (id: T) => void;
  label: string;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={`no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 py-1 ${className}`}>
      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <button
            key={opt.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(opt.id)}
            className={`min-h-tap shrink-0 rounded-pill px-5 text-sm font-medium transition-colors duration-fast ${
              active ? 'bg-accent text-on-accent shadow-1' : 'border border-line bg-surface text-ink hover:border-accent hover:text-accent'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
