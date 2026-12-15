import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { ChevronDown, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { Logo } from '@/components/brand/Logo';
import { useT } from '@/i18n';
import type { Role } from '@/api/types';
// MIGRATION-NOTE (audit phase 3): every menu comes from navConfig.ts (the only nav definition; check:nav).
import { bottomTabs, isActive, sidebarGroups, type NavItem } from './navConfig';
import { toggleSidebar } from './frameState';

const itemCls = (active: boolean) =>
  `ek-item relative w-full transition-colors duration-fast ${active ? 'bg-accent-soft font-semibold text-accent' : 'text-muted hover:bg-surface-2 hover:text-ink'}`;

const Bar = () => <span className="absolute inset-y-0 left-0 w-[3px] rounded-r-pill bg-accent" aria-hidden="true" />;

const readOpen = (key?: string): boolean | null => {
  if (!key || typeof window === 'undefined') return null;
  try {
    const v = window.localStorage.getItem(key);
    return v === null ? null : v === '1';
  } catch {
    return null;
  }
};

/**
 * Location for the active state. MIGRATION-NOTE (audit phase 3): the server never sees the #hash, so items that match a
 * section (/about#resources, /faq#web-guide) rendered differently on the client and broke hydration; the hash only
 * counts after the first client render.
 */
const useNavLocation = () => {
  const { pathname, hash } = useLocation();
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  return { pathname, hash: hydrated ? hash : '' };
};

/** True when the nav is the narrow icon rail (the container query in tokens.css switches at 200px). */
const inRail = (el: HTMLElement | null) => ((el?.closest('.ek-nav-host') as HTMLElement | null)?.clientWidth ?? 999) < 200;

const Entry: React.FC<{ item: NavItem }> = ({ item }) => {
  const { t } = useT();
  const { pathname, hash } = useNavLocation();
  const childActive = item.children?.some((c) => isActive(pathname, hash, c)) ?? false;
  const [opened, setOpened] = useState<boolean | null>(null);
  const [flyTop, setFlyTop] = useState<number | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const li = useRef<HTMLLIElement>(null);
  // Remembered groups restore their state after hydration (SSR renders the route default).
  useEffect(() => setOpened(readOpen(item.remember)), [item.remember]);
  // ...and expand whenever one of their pages is open.
  useEffect(() => {
    if (childActive) setOpened(true);
  }, [childActive, pathname]);
  // The rail flyout closes on navigation and on a click outside it.
  useEffect(() => setFlyTop(null), [pathname]);
  useEffect(() => {
    if (flyTop === null) return undefined;
    const close = (e: MouseEvent) => {
      if (!li.current?.contains(e.target as Node)) setFlyTop(null);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [flyTop]);
  const open = (opened ?? childActive) || flyTop !== null;
  const Icon = item.icon;

  if (item.children) {
    const toggle = () => {
      if (inRail(btn.current)) {
        setFlyTop(flyTop === null ? Math.max(8, (btn.current?.getBoundingClientRect().top ?? 0) - 8) : null);
        return;
      }
      const next = !(opened ?? childActive);
      setOpened(next);
      if (item.remember)
        try {
          window.localStorage.setItem(item.remember, next ? '1' : '0');
        } catch {
          /* private mode */
        }
    };
    const onKey = (e: React.KeyboardEvent) => {
      if (e.key === 'Escape' && flyTop !== null) {
        e.stopPropagation();
        setFlyTop(null);
        btn.current?.focus();
      }
    };
    const listId = `nav-${item.to.replace(/\W+/g, '-')}`;
    return (
      <li ref={li} onKeyDown={onKey} data-nav={item.remember ? item.to : undefined}>
        <button ref={btn} type="button" aria-expanded={open} aria-controls={listId} onClick={toggle} className={itemCls(childActive)}>
          {childActive && <Bar />}
          <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span>{t(item.label)}</span>
          <ChevronDown className={`ek-wide-only ml-auto h-4 w-4 transition-transform duration-fast ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
        {open && (
          <ul id={listId} className={item.remember ? 'ek-flyout' : undefined} data-open={flyTop !== null || undefined} style={flyTop !== null ? { top: flyTop } : undefined}>
            {item.remember && (
              <li className="ek-flyout-title" aria-hidden="true">
                {t(item.label)}
              </li>
            )}
            {item.children.map((c) => {
              const active = isActive(pathname, hash, c);
              return (
                <li key={c.to}>
                  <Link
                    to={c.to}
                    aria-current={active ? 'page' : undefined}
                    className={`ek-subitem relative ${active ? 'bg-accent-soft font-semibold text-accent' : 'text-muted hover:bg-surface-2 hover:text-ink'}`}
                  >
                    {active && item.remember && <Bar />}
                    {t(c.label)}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </li>
    );
  }

  const active = isActive(pathname, hash, item);
  return (
    <li>
      <Link to={item.to} aria-current={active ? 'page' : undefined} className={itemCls(active)}>
        {active && <Bar />}
        <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
        <span>{t(item.label)}</span>
      </Link>
    </li>
  );
};

/** The grouped menu. Used by the desktop sidebar (label "Main") and the mobile drawer (label "Menu"). */
export const SidebarNav: React.FC<{ label: string; signedIn: boolean; role?: Role }> = ({ label, signedIn, role }) => {
  const { t } = useT();
  // Role section: only the signed-in user's own role (navConfig.sidebarGroups).
  const groups = sidebarGroups(signedIn, role);
  return (
    <nav aria-label={label} className="min-h-0 flex-1 overflow-y-auto pb-6">
      {groups.map((g) => (
        <div key={g.id} role="group" aria-label={t(g.title)} className="ek-group">
          <p className="ek-wide-only px-4 pb-1 pt-4 text-xs font-semibold uppercase tracking-[0.12em] text-muted" aria-hidden="true">
            {t(g.title)}
          </p>
          <ul>
            {g.items.map((item) => (
              <Entry key={`${g.id}-${item.label}`} item={item} />
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
};

/** Desktop/tablet sidebar. Wide shows the full logo and rows; narrow is an icon rail (CSS container query). */
export const Sidebar: React.FC<{ signedIn: boolean; role?: Role; onToggle?: () => void }> = ({ signedIn, role, onToggle }) => {
  const { t } = useT();
  return (
    <aside className="ek-side fixed inset-y-0 left-0 z-30 hidden border-r border-line bg-surface md:block">
      <div className="ek-nav-host flex h-full flex-col">
        <div className="ek-side-head">
          <span className="ek-rail-only">
            <Logo variant="mark" height={36} linked />
          </span>
          <span className="ek-wide-only">
            <Logo variant="horizontal" height={36} linked />
          </span>
          <button
            type="button"
            onClick={onToggle ?? toggleSidebar}
            aria-label={t('frame.toggleSidebar')}
            title={t('frame.toggleSidebar')}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-surface-2 hover:text-ink"
          >
            <PanelLeftClose className="ek-wide-only h-5 w-5" aria-hidden="true" />
            <PanelLeftOpen className="ek-rail-only h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <SidebarNav label="Main" signedIn={signedIn} role={role} />
      </div>
    </aside>
  );
};

/** Phones: Home / Courses / Tests / My Learning (or the role's console) / Profile. */
export const BottomTabBar: React.FC<{ signedIn: boolean; role?: Role }> = ({ signedIn, role }) => {
  const { t } = useT();
  const { pathname, hash } = useNavLocation();
  return (
    <nav aria-label={t('frame.quickLinks')} className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-sm md:hidden">
      <ul className="mx-auto flex max-w-lg">
        {bottomTabs(signedIn, role).map((item) => {
          const active = isActive(pathname, hash, item);
          const Icon = item.icon;
          return (
            <li key={item.to} className="flex-1">
              <Link to={item.to} aria-current={active ? 'page' : undefined} className={`relative flex min-h-[60px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${active ? 'text-accent' : 'text-muted'}`}>
                {active && <span className="absolute inset-x-5 top-0 h-[3px] rounded-b-pill bg-accent" aria-hidden="true" />}
                <Icon className="h-6 w-6" aria-hidden="true" />
                {t(item.label)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
};
