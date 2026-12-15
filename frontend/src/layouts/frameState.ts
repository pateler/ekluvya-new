import { useEffect, useState } from 'react';
import { useLocation } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { getMe } from '@/api/account';
import { legacyToken } from '@/api/http';
import { useAppStore } from '@/stores/useAppStore';

export type FrameVariant = 'marketing' | 'app' | 'auth' | 'focus';

const AUTH = /^\/(login|auth\/callback|profiles|device-limit|consent)\/?$/;
const FOCUS = /^\/(exam\/|app\/watch\/|watch\/)/;
const APP = /^\/(app|my-learning|reports|home\/courses|dashboard|parent|teacher|school-admin|admin|subscription|payment|payment-status|invoices|exam|landing|setup|practice|report|profile|settings|account-delete|change-password)(\/|$)/;

/** Which look the frame takes. Derived from the path alone, so server and client render the same markup. */
export function frameVariant(pathname: string): FrameVariant {
  if (AUTH.test(pathname)) return 'auth';
  if (FOCUS.test(pathname)) return 'focus';
  return APP.test(pathname) ? 'app' : 'marketing';
}

export const SIDEBAR_KEY = 'ek-sidebar';

/** Flip the desktop sidebar and remember it. index.html applies the stored value before first paint. */
export function toggleSidebar(): void {
  const root = document.documentElement;
  const current = root.getAttribute('data-sidebar') ?? (window.matchMedia('(min-width: 1024px)').matches ? 'expanded' : 'collapsed');
  const next = current === 'expanded' ? 'collapsed' : 'expanded';
  root.setAttribute('data-sidebar', next);
  try {
    window.localStorage.setItem(SIDEBAR_KEY, next);
  } catch {
    /* private mode */
  }
}

/** Signed in or not, without calling an authenticated API for visitors (no token → no request). */
export function useViewer() {
  const { pathname } = useLocation();
  const stored = useAppStore((s) => s.user);
  const setUser = useAppStore((s) => s.setUser);
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => setToken(legacyToken()), [pathname, stored]);
  const me = useQuery({ queryKey: ['me'], queryFn: getMe, enabled: !!token, retry: false, staleTime: 5 * 60_000 });
  useEffect(() => {
    if (token && me.data && !useAppStore.getState().user) setUser(me.data as never);
  }, [token, me.data, setUser]);
  const user = stored ?? me.data ?? null;
  return { signedIn: !!stored || !!token, user };
}
