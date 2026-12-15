import React, { Suspense, useEffect, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router';
import { useT } from '@/i18n';
import { Drawer } from '@/components/ui/Modal';
import { ToastViewport } from '@/components/ui/Toast';
import { OfflineBanner } from '@/components/ui/States';
import { CommandPalette, usePaletteShortcut } from '@/components/shell/CommandPalette';
import { SupportBotWidget } from '@/components/blocks/SupportBotWidget';
import type { Role } from '@/api/types';
import { AppHeader } from './AppHeader';
import { AppFooter } from './AppFooter';
import { BottomTabBar, Sidebar, SidebarNav } from './Sidebar';
import { FloatingActionButtons } from './FloatingActionButtons';
import { frameVariant, useViewer } from './frameState';
import { needsPasswordChange } from '@/auth/staffSession';
import { legacyToken } from '@/api/http';

const Loading = () => (
  <div role="status" className="flex min-h-[50vh] items-center justify-center">
    <span className="ek-skeleton h-2 w-40 rounded-pill" aria-hidden="true" />
    <span className="sr-only">Loading Ekluvya…</span>
  </div>
);

/**
 * THE frame: sidebar, header and footer around every route (App.tsx mounts it once as the parent layout route).
 * Nothing else renders these three (npm run check:layout).
 */
export const AppFrame: React.FC = () => {
  const { t } = useT();
  const { pathname, hash } = useLocation();
  const { signedIn, user } = useViewer();
  const variant = frameVariant(pathname);
  const [menu, setMenu] = useState(false);
  const [focusOpen, setFocusOpen] = useState(false);
  usePaletteShortcut();
  useEffect(() => {
    setMenu(false);
    setFocusOpen(false);
  }, [pathname, hash]);
  // MIGRATION-NOTE (audit phase 4): a teacher/parent signed in with a temporary password from the admin must choose
  // their own before any other page (client-side; the flag comes from POST /api/auth/staff-login).
  const navigate = useNavigate();
  const { search } = useLocation();
  useEffect(() => {
    if (pathname === '/change-password' || pathname === '/login' || !needsPasswordChange() || !legacyToken()) return;
    navigate(`/change-password?next=${encodeURIComponent(pathname + search)}`, { replace: true });
  }, [pathname, search, navigate]);
  const role = user?.role as Role | undefined;

  return (
    <div
      className="ek-frame min-h-screen bg-canvas text-ink"
      data-variant={variant}
      data-focus={variant === 'focus' ? (focusOpen ? 'open' : 'closed') : undefined}
    >
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-90 focus:rounded-pill focus:bg-accent focus:px-4 focus:py-2 focus:text-on-accent">
        {t('shell.skip')}
      </a>
      <Sidebar signedIn={signedIn} role={role} onToggle={variant === 'focus' ? () => setFocusOpen((o) => !o) : undefined} />
      <div className="ek-content flex min-h-screen flex-col pb-[60px] md:pb-0">
        <OfflineBanner />
        <AppHeader signedIn={signedIn} name={user?.name} role={role} onMenu={() => setMenu(true)} />
        <main id="main" tabIndex={-1} className="min-w-0 flex-1 outline-hidden">
          <Suspense fallback={<Loading />}>
            <Outlet />
          </Suspense>
        </main>
        <AppFooter compact={variant !== 'marketing'} />
      </div>
      <Drawer open={menu} onClose={() => setMenu(false)} title={t('frame.menu')}>
        <div className="ek-nav-host flex min-h-0 flex-1 flex-col">
          <SidebarNav label={t('frame.menu')} signedIn={signedIn} role={role} />
        </div>
      </Drawer>
      <BottomTabBar signedIn={signedIn} role={role} />
      {variant === 'marketing' && (
        <>
          <FloatingActionButtons />
          <SupportBotWidget />
        </>
      )}
      <CommandPalette />
      <ToastViewport />
    </div>
  );
};
