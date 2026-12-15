import React, { useEffect } from 'react';
import { BookOpen } from 'lucide-react';
import { useT } from '@/i18n';
import { Drawer } from '@/components/ui/Modal';
import { TracksPanel } from '@/components/shell/TracksPanel';
import { useShellStore } from '@/components/shell/shellStore';

interface AppShellProps {
  children: React.ReactNode;
  /** Show the Tracks panel (courses explorer): a second column inside the content area only. */
  tracks?: { activeCourseId?: string; onSelect: (courseId: string) => void };
}

/** App-screen variant of AppFrame: content padding and the optional Tracks column. Sidebar/header/footer are AppFrame's. */
export const AppShell: React.FC<AppShellProps> = ({ children, tracks }) => {
  const { t } = useT();
  const { tracksCollapsed, setTracksCollapsed, tracksDrawerOpen, setTracksDrawer } = useShellStore();
  useEffect(() => setTracksDrawer(false), [tracks?.activeCourseId, setTracksDrawer]);

  return (
    <>
      <div className="flex gap-6 px-4 pb-8 pt-4 lg:px-6">
        {tracks && !tracksCollapsed && (
          <aside className="sticky top-[88px] hidden h-[calc(100vh-104px)] w-tracks shrink-0 overflow-hidden rounded-3xl border border-line bg-surface shadow-1 xl:block">
            <TracksPanel activeCourseId={tracks.activeCourseId} onSelect={tracks.onSelect} onCollapse={() => setTracksCollapsed(true)} />
          </aside>
        )}
        <div className="min-w-0 flex-1">
          {tracks && (
            <button
              type="button"
              onClick={() => (tracksCollapsed ? setTracksCollapsed(false) : setTracksDrawer(true))}
              className={`mb-3 inline-flex min-h-tap items-center gap-2 rounded-pill border border-line bg-surface px-4 text-sm font-medium text-ink ${tracksCollapsed ? '' : 'xl:hidden'}`}
            >
              <BookOpen className="h-4 w-4 text-accent" aria-hidden="true" />
              {t('shell.tracksOpen')}
            </button>
          )}
          {children}
        </div>
      </div>
      {tracks && (
        <Drawer open={tracksDrawerOpen} onClose={() => setTracksDrawer(false)} title={t('shell.tracks')}>
          <TracksPanel inDrawer activeCourseId={tracks.activeCourseId} onSelect={tracks.onSelect} />
        </Drawer>
      )}
    </>
  );
};
