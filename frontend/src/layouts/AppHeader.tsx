import React from 'react';
import { Link, useNavigate } from 'react-router';
import { Bell, ClipboardCheck, Flame, Lightbulb, LogOut, Menu, Search } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getGamification, getInbox, getNotifications, markAllNotificationsRead, type AppNotification } from '@/api/learner';
import { logout } from '@/api/account';
import { useAppStore } from '@/stores/useAppStore';
import { useT, type TKey } from '@/i18n';
import { Logo } from '@/components/brand/Logo';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { LanguageSwitcher } from '@/components/ui/LanguageSwitcher';
import { Popover } from '@/components/shell/Popover';
import { AVATAR_MENU } from './navConfig';
import { useShellStore } from '@/components/shell/shellStore';

const ROUND =
  'relative flex h-10 min-w-9 items-center justify-center rounded-pill border border-line bg-surface text-ink hover:bg-surface-2 sm:h-11 sm:min-w-11';

const Streak: React.FC<{ signedIn: boolean }> = ({ signedIn }) => {
  const { t } = useT();
  // Authenticated API: only for signed-in viewers.
  const game = useQuery({ queryKey: ['gamification'], queryFn: getGamification, enabled: signedIn, retry: false });
  if (!signedIn) {
    return (
      <Link to="/login" title={t('frame.streakLogin')} aria-label={t('frame.streakLogin')} className={`${ROUND} gap-1 px-2 text-sm font-semibold text-muted`}>
        <Flame className="h-4 w-4" aria-hidden="true" />0
      </Link>
    );
  }
  const s = game.data?.stats;
  return (
    <Popover
      className="w-64"
      trigger={({ open, toggle, id, ref }) => (
        <button ref={ref} type="button" onClick={toggle} aria-expanded={open} aria-controls={id} aria-label={`${t('frame.streak')}: ${s?.current_streak ?? 0}`} className={`${ROUND} gap-1 px-2 text-sm font-semibold`}>
          <Flame className="h-4 w-4 text-accent" aria-hidden="true" />
          {s?.current_streak ?? 0}
        </button>
      )}
    >
      {() => (
        <dl className="space-y-3 p-4 text-sm">
          {[
            [t('frame.streak'), t('frame.days', { n: s?.current_streak ?? 0 })],
            [t('frame.dailyGoal'), t('frame.minutes', { done: s?.today.minutes ?? 0, goal: s?.daily_goal_minutes ?? 0 })],
            [t('frame.bestStreak'), t('frame.days', { n: s?.longest_streak ?? 0 })],
          ].map(([k, v]) => (
            <div key={k} className="flex justify-between gap-3">
              <dt className="text-muted">{k}</dt>
              <dd className="font-semibold text-ink">{v}</dd>
            </div>
          ))}
        </dl>
      )}
    </Popover>
  );
};

// MIGRATION-NOTE (audit 2026-12-14): the bell also reads /api/notifications (digest, doubt, live, child-link and export
// notices; title/body are translation keys) next to the F3 reminder inbox, and can mark them read.
// Backend links that predate the /app routes map to the current pages.
const NOTIF_LINKS: Record<string, string> = { '/doubts': '/app/doubts', '/live': '/app/live' };
type BellItem = { id: string; title: string; body: string; read: boolean; at: string; link: string | null };

const Notifications: React.FC<{ signedIn: boolean; student: boolean }> = ({ signedIn, student }) => {
  const { t, lang } = useT();
  const qc = useQueryClient();
  // The F3 reminder inbox is student-only (studentOnlyStrict); other roles only read /api/notifications.
  const inbox = useQuery({ queryKey: ['inbox'], queryFn: getInbox, enabled: signedIn && student, retry: false });
  const notices = useQuery({ queryKey: ['notifications'], queryFn: getNotifications, enabled: signedIn, retry: false });
  const markRead = useMutation({ mutationFn: markAllNotificationsRead, onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }) });
  const fill = (n: AppNotification): Record<string, string | number> => {
    const at = typeof n.params.at === 'string' ? new Date(n.params.at) : null;
    return { ...n.params, ...(at && !Number.isNaN(at.getTime()) ? { at: at.toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN', { dateStyle: 'medium', timeStyle: 'short' }) } : {}) };
  };
  const items: BellItem[] = signedIn
    ? [
        ...(notices.data?.items ?? []).map((n) => ({
          id: n.id,
          title: t(n.title_key as TKey, fill(n)),
          body: t(n.body_key as TKey, fill(n)),
          read: n.read,
          at: n.created_at,
          link: n.link ? (NOTIF_LINKS[n.link] ?? n.link) : null,
        })),
        // /api/reminders/inbox rows carry no text (id, day, read, created_at), so the bell writes the F3 reminder itself.
        ...(inbox.data?.items ?? []).map((i) => ({ id: `r-${i.id}`, title: i.title || t('notif.reminder.title'), body: i.body || t('notif.reminder.body'), read: Boolean(i.read), at: i.created_at, link: '/my-learning' })),
      ].sort((a, b) => b.at.localeCompare(a.at))
    : [];
  const unread = items.filter((i) => !i.read).length;
  return (
    <Popover
      className="w-72 sm:w-80"
      trigger={({ open, toggle, id, ref }) => (
        <button ref={ref} type="button" onClick={toggle} aria-expanded={open} aria-controls={id} aria-label={unread ? `${t('shell.notifications')} (${unread})` : t('shell.notifications')} className={ROUND}>
          <Bell className="h-5 w-5" aria-hidden="true" />
          {unread > 0 && <span className="absolute right-2.5 top-2.5 h-2 w-2 rounded-pill bg-accent-vivid" aria-hidden="true" />}
        </button>
      )}
    >
      {(close) => (
        <div>
          <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
            <p className="text-sm font-semibold text-ink">{t('shell.notifications')}</p>
            {(notices.data?.unread ?? 0) > 0 && (
              <button type="button" onClick={() => markRead.mutate()} disabled={markRead.isPending} className="min-h-tap text-xs font-medium text-accent hover:underline disabled:opacity-60">
                {t('shell.markAllRead')}
              </button>
            )}
          </div>
          {/* Loading and error must not read as "all caught up" (audit spot-check). */}
          {signedIn && !items.length && (notices.isLoading || inbox.isLoading) ? (
            <p role="status" className="px-4 py-6 text-center text-sm text-muted">{t('common.loading')}</p>
          ) : signedIn && !items.length && notices.isError ? (
            <div role="alert" className="px-4 py-6 text-center text-sm text-muted">
              <p>{t('common.errorTitle')}</p>
              <button type="button" onClick={() => void notices.refetch()} className="mt-2 min-h-tap font-medium text-accent hover:underline">
                {t('common.retry')}
              </button>
            </div>
          ) : !items.length ? (
            <div className="px-4 py-6 text-center">
              <Bell className="mx-auto h-8 w-8 text-muted" aria-hidden="true" />
              <p className="mt-2 text-sm text-muted">{signedIn ? t('shell.notificationsEmpty') : t('frame.notificationsLogin')}</p>
            </div>
          ) : (
            <ul className="max-h-80 divide-y divide-line overflow-y-auto">
              {items.map((n) => {
                const text = (
                  <>
                    <p className={`text-sm ${n.read ? 'text-muted' : 'font-medium text-ink'}`}>{n.title}</p>
                    <p className="mt-0.5 text-xs text-muted">{n.body}</p>
                  </>
                );
                return (
                  <li key={n.id}>
                    {n.link?.startsWith('/') ? (
                      <Link to={n.link} onClick={close} className="block px-4 py-3 hover:bg-surface-2">
                        {text}
                      </Link>
                    ) : (
                      <div className="px-4 py-3">{text}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          <Link to={signedIn ? '/settings#reminders' : '/login'} onClick={close} className="block border-t border-line px-4 py-3 text-sm font-medium text-accent hover:bg-surface-2">
            {signedIn ? t('shell.menu.settings') : t('frame.login')}
          </Link>
        </div>
      )}
    </Popover>
  );
};

// Old-site Suggestion Box (lazy: only loads when opened).
const SuggestionDialog = React.lazy(() => import('@/components/shell/SuggestionDialog').then((m) => ({ default: m.SuggestionDialog })));

const AvatarMenu: React.FC<{ name?: string; role?: string }> = ({ name, role }) => {
  const { t } = useT();
  const [suggest, setSuggest] = React.useState(false);
  const setUser = useAppStore((s) => s.setUser);
  const navigate = useNavigate();
  // MIGRATION-NOTE (audit phase 3): the avatar menu's links live in navConfig with every other menu.
  const links = AVATAR_MENU;
  return (
    <>
    <Popover
      className="w-64"
      trigger={({ open, toggle, id, ref }) => (
        <button ref={ref} type="button" onClick={toggle} aria-expanded={open} aria-controls={id} aria-label={t('shell.account')} className="flex h-10 w-10 items-center justify-center rounded-pill bg-indigo-soft text-base font-semibold text-indigo ring-1 ring-line sm:h-11 sm:w-11">
          {(name || 'E').trim().charAt(0).toUpperCase()}
        </button>
      )}
    >
      {(close) => (
        <div className="py-2">
          {name && (
            <div className="border-b border-line px-4 pb-3 pt-1">
              <p className="truncate text-sm font-semibold text-ink">{name}</p>
              {role && <p className="text-xs text-muted">{t(`common.role.${role}` as TKey)}</p>}
            </div>
          )}
          <ul className="py-1">
            {links.map(({ to, label, icon: Icon }) => (
              <li key={to}>
                <Link to={to} onClick={close} className="flex min-h-tap items-center gap-3 px-4 text-sm text-ink hover:bg-surface-2">
                  <Icon className="h-4 w-4 text-muted" aria-hidden="true" />
                  {t(label)}
                </Link>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => (close(), setSuggest(true))} className="flex min-h-tap w-full items-center gap-3 border-t border-line px-4 text-sm text-ink hover:bg-surface-2">
            <Lightbulb className="h-4 w-4 text-muted" aria-hidden="true" />
            {t('shell.menu.suggest')}
          </button>
          <button
            type="button"
            onClick={async () => {
              close();
              await logout().catch(() => undefined);
              try {
                window.sessionStorage.removeItem('token');
                window.localStorage.removeItem('token');
              } catch {
                /* ignore */
              }
              setUser(null);
              navigate('/login');
            }}
            className="flex min-h-tap w-full items-center gap-3 border-t border-line px-4 text-sm text-danger hover:bg-surface-2"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            {t('common.signOut')}
          </button>
        </div>
      )}
    </Popover>
    {suggest && (
      <React.Suspense fallback={null}>
        <SuggestionDialog open onClose={() => setSuggest(false)} />
      </React.Suspense>
    )}
    </>
  );
};

export const AppHeader: React.FC<{ signedIn: boolean; name?: string; role?: string; onMenu: () => void }> = ({ signedIn, name, role, onMenu }) => {
  const { t, lang: language } = useT();
  const setPalette = useShellStore((s) => s.setPalette);
  const setLanguage = useAppStore((s) => s.setLanguage);
  const other = language === 'en' ? 'hi' : 'en';
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-canvas/90 backdrop-blur-sm">
      <div className="flex h-topbar items-center gap-0.5 px-1.5 sm:gap-2 sm:px-4 lg:px-6">
        <button type="button" onClick={onMenu} aria-label={t('shell.openMenu')} className={`${ROUND} md:hidden`}>
          <Menu className="h-5 w-5" aria-hidden="true" />
        </button>
        <span className="md:hidden">
          <Logo variant="mark" height={30} linked />
        </span>
        <button
          type="button"
          onClick={() => setPalette(true)}
          aria-keyshortcuts="/ Control+K Meta+K"
          aria-label={t('shell.searchPlaceholder')}
          className="hidden min-h-12 w-full max-w-[640px] items-center gap-3 rounded-2xl border border-line bg-surface px-4 text-left text-muted shadow-1 hover:border-accent/40 lg:flex"
        >
          <Search className="h-5 w-5" aria-hidden="true" />
          <span className="flex-1 truncate">{t('shell.searchPlaceholder')}</span>
          <kbd className="rounded-md border border-line px-1.5 py-0.5 text-xs">/</kbd>
        </button>
        <div className="ml-auto flex items-center gap-px sm:gap-2">
          <Link
            to="/landing"
            aria-label={t('frame.practiceTests')}
            title={t('frame.practiceTests')}
            className="relative flex h-10 min-w-9 shrink-0 items-center justify-center gap-2 rounded-pill bg-accent-soft text-sm font-semibold text-accent hover:bg-accent hover:text-on-accent sm:h-11 sm:min-w-11 xl:px-4"
          >
            <ClipboardCheck className="h-5 w-5" aria-hidden="true" />
            <span className="hidden whitespace-nowrap xl:inline">{t('frame.practiceTests')}</span>
          </Link>
          <button type="button" onClick={() => setPalette(true)} aria-label={t('common.search')} className={`${ROUND} lg:hidden`}>
            <Search className="h-5 w-5" aria-hidden="true" />
          </button>
          {/* signed out, the streak is only a second login link: drop it where space is tight */}
          <span className={signedIn ? 'contents' : 'hidden sm:contents'}>
            <Streak signedIn={signedIn} />
          </span>
          <Notifications signedIn={signedIn} student={!role || role === 'student'} />
          <button
            type="button"
            lang={other}
            onClick={() => {
              setLanguage(other);
              document.documentElement.lang = other;
            }}
            aria-label={t('shell.languageSwitch', { lang: other === 'en' ? 'English' : 'हिन्दी' })}
            className={`${ROUND} text-xs font-semibold sm:hidden`}
          >
            {language === 'en' ? 'EN' : 'हि'}
          </button>
          {/* wrappers: the controls set their own display, so visibility is decided here */}
          <span className="hidden sm:contents">
            <LanguageSwitcher />
            <ThemeToggle />
          </span>
          <span className="contents sm:hidden">
            <ThemeToggle compact />
          </span>
          {signedIn ? (
            <AvatarMenu name={name} role={role} />
          ) : (
            <Link to="/login" className="inline-flex min-h-10 items-center rounded-pill bg-accent px-2.5 text-sm font-semibold text-on-accent shadow-1 hover:bg-accent-hover sm:min-h-11 sm:px-5">
              {t('frame.login')}
            </Link>
          )}
        </div>
      </div>
    </header>
  );
};
