import { create } from 'zustand';

export type ThemePref = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

export const THEME_COOKIE = 'ek-theme';
const STORAGE_KEY = 'ek-theme';

/** Parse the `ek-theme` cookie from a Cookie header (SSR) or document.cookie (client). */
export function themeFromCookie(cookieHeader: string | undefined | null): ResolvedTheme | null {
  const match = cookieHeader?.match(/(?:^|;\s*)ek-theme=(light|dark)(?:;|$)/);
  return (match?.[1] as ResolvedTheme) ?? null;
}

function systemTheme(): ResolvedTheme {
  if (typeof window === 'undefined' || !window.matchMedia) return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function readPref(): ThemePref {
  if (typeof document === 'undefined') return 'system';
  const fromCookie = themeFromCookie(document.cookie);
  if (fromCookie) return fromCookie;
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === 'light' || stored === 'dark') return stored;
  } catch {
    /* storage blocked */
  }
  return 'system';
}

function persist(pref: ThemePref): void {
  const maxAge = pref === 'system' ? 0 : 60 * 60 * 24 * 365;
  document.cookie = `${THEME_COOKIE}=${pref}; Max-Age=${maxAge}; Path=/; SameSite=Lax`;
  try {
    if (pref === 'system') window.localStorage.removeItem(STORAGE_KEY);
    else window.localStorage.setItem(STORAGE_KEY, pref);
  } catch {
    /* storage blocked */
  }
}

export function applyTheme(theme: ResolvedTheme): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.classList.toggle('dark', theme === 'dark');
  root.style.colorScheme = theme;
}

interface ThemeState {
  pref: ThemePref;
  resolved: ResolvedTheme;
  /** Called once on the client after hydration (SSR always renders the light default). */
  hydrate: () => () => void;
  setPref: (pref: ThemePref) => void;
  toggle: () => void;
}

const withViewTransition = (fn: () => void) => {
  const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (doc.startViewTransition && !reduce) doc.startViewTransition(fn);
  else fn();
};

export const useThemeStore = create<ThemeState>((set, get) => ({
  pref: 'system',
  resolved: 'light',
  hydrate: () => {
    const pref = readPref();
    const resolved = pref === 'system' ? systemTheme() : pref;
    applyTheme(resolved);
    set({ pref, resolved });
    const media = window.matchMedia?.('(prefers-color-scheme: dark)');
    const onChange = () => {
      if (get().pref !== 'system') return;
      const next = systemTheme();
      applyTheme(next);
      set({ resolved: next });
    };
    media?.addEventListener?.('change', onChange);
    return () => media?.removeEventListener?.('change', onChange);
  },
  setPref: (pref) => {
    const resolved = pref === 'system' ? systemTheme() : pref;
    persist(pref);
    withViewTransition(() => applyTheme(resolved));
    set({ pref, resolved });
  },
  toggle: () => get().setPref(get().resolved === 'dark' ? 'light' : 'dark'),
}));
