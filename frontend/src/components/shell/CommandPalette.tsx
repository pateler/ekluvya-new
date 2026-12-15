import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { BookOpen, FileVideo, Layers, Search } from 'lucide-react';
import { useSearch } from '@/api/hooks';
import { useT } from '@/i18n';
import { PALETTE_JUMPS } from '@/layouts/navConfig';
import { useShellStore } from './shellStore';

const KIND_ICON = { course: Layers, chapter: BookOpen, video: FileVideo };

function useDebounced<T>(value: T, ms = 200): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = window.setTimeout(() => setV(value), ms);
    return () => window.clearTimeout(id);
  }, [value, ms]);
  return v;
}

/** Global ⌘K / Ctrl+K / "/" shortcut. Mounted once by AppShell (and MarketingLayout). */
export function usePaletteShortcut() {
  const setPalette = useShellStore((s) => s.setPalette);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const typing = target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
      if ((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setPalette(true);
      } else if (e.key === '/' && !typing) {
        e.preventDefault();
        setPalette(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setPalette]);
}

/** Combobox-style command palette (F16): debounced search + quick jumps, arrow keys + Enter. */
export const CommandPalette: React.FC = () => {
  const { t } = useT();
  const navigate = useNavigate();
  const { paletteOpen, setPalette } = useShellStore();
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const debounced = useDebounced(q);
  const results = useSearch(debounced);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();

  // MIGRATION-NOTE (audit phase 3): quick jumps come from navConfig (was a separate list with Saved → /app/saved).
  const jumps = useMemo(() => PALETTE_JUMPS.map((j, i) => ({ id: `j-${i}`, title: t(j.label), href: j.to, kind: i < 2 ? ('course' as const) : ('chapter' as const) })), [t]);
  const items = debounced.trim().length > 1 ? (results.data ?? []).slice(0, 8) : jumps;
  const options = [...items, ...(q.trim() ? [{ id: 'all', title: t('shell.palette.seeAll', { q: q.trim() }), href: `/app/search?q=${encodeURIComponent(q.trim())}`, kind: 'chapter' as const }] : [])];

  useEffect(() => {
    if (paletteOpen) {
      setQ('');
      setActive(0);
      window.setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [paletteOpen]);
  useEffect(() => setActive(0), [debounced]);

  if (!paletteOpen) return null;
  const close = () => setPalette(false);
  const go = (href: string) => {
    close();
    navigate(href);
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(options.length - 1, a + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === 'Enter' && options[active]) {
      e.preventDefault();
      go(options[active].href);
    }
  };

  return (
    <div className="fixed inset-0 z-80 flex items-start justify-center px-3 pt-[10vh]">
      <div className="absolute inset-0 bg-scrim" onClick={close} aria-hidden="true" />
      <div role="dialog" aria-modal="true" aria-label={t('shell.palette.title')} className="ek-enter relative w-full max-w-xl overflow-hidden rounded-3xl border border-line bg-surface shadow-3">
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Search className="h-5 w-5 shrink-0 text-muted" aria-hidden="true" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKey}
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={options[active] ? `${listId}-${options[active].id}` : undefined}
            aria-autocomplete="list"
            placeholder={t('shell.searchPlaceholder')}
            className="min-h-[56px] flex-1 bg-transparent text-base text-ink outline-hidden placeholder:text-muted"
          />
          <kbd className="hidden rounded-md border border-line px-1.5 py-0.5 text-xs text-muted sm:block">Esc</kbd>
        </div>
        <p className="px-4 pt-3 text-xs font-medium uppercase tracking-wider text-muted">
          {debounced.trim().length > 1 ? t('shell.palette.results') : t('shell.palette.jump')}
        </p>
        <ul id={listId} role="listbox" aria-label={t('shell.palette.results')} className="max-h-[50vh] overflow-y-auto p-2">
          {results.isFetching && debounced.trim().length > 1 && <li className="px-3 py-2 text-sm text-muted">{t('common.loading')}</li>}
          {options.map((o, i) => {
            const Icon = KIND_ICON[o.kind];
            return (
              <li
                key={o.id}
                id={`${listId}-${o.id}`}
                role="option"
                aria-selected={i === active}
                onMouseEnter={() => setActive(i)}
                onClick={() => go(o.href)}
                className={`flex min-h-tap cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-sm ${i === active ? 'bg-accent-soft text-ink' : 'text-ink'}`}
              >
                <Icon className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
                <span className="flex-1 truncate">{o.title}</span>
                {'subtitle' in o && o.subtitle && <span className="truncate text-xs text-muted">{String(o.subtitle)}</span>}
              </li>
            );
          })}
          {debounced.trim().length > 1 && !results.isFetching && (results.data?.length ?? 0) === 0 && (
            <li className="px-3 py-2 text-sm text-muted">{t('common.noResults')}</li>
          )}
        </ul>
        <p className="border-t border-line px-4 py-2 text-xs text-muted">{t('shell.palette.hint')}</p>
      </div>
    </div>
  );
};
