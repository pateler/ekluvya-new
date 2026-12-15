import React, { useState } from 'react';
import { BookMarked, ChevronDown, ChevronUp, ClipboardList, GraduationCap, Lightbulb, Menu, School } from 'lucide-react';
import { useTracks } from '@/api/hooks';
import { useT } from '@/i18n';
import { Skeleton } from '@/components/ui/Toast';
import { ErrorState } from '@/components/ui/States';

const GROUP_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  school: School,
  college: GraduationCap,
  'smart skills': Lightbulb,
  'test yourself': ClipboardList,
};
const TRACK_BAR = ['bg-track-1', 'bg-track-2', 'bg-track-3', 'bg-track-4', 'bg-track-5', 'bg-track-6', 'bg-track-7'];

/** Track index -> palette slot (also used for subject chips / chart series elsewhere). */
export const trackBar = (i: number) => TRACK_BAR[i % TRACK_BAR.length];

interface TracksPanelProps {
  activeCourseId?: string;
  onSelect: (courseId: string) => void;
  onCollapse?: () => void;
  /** Drawer mode hides the header (the drawer has its own title). */
  inDrawer?: boolean;
}

/** "Tracks" panel from the spec: collapsible groups (School, College, Smart Skills, Test Yourself) of coloured track rows. */
export const TracksPanel: React.FC<TracksPanelProps> = ({ activeCourseId, onSelect, onCollapse, inDrawer }) => {
  const { t } = useT();
  const tracks = useTracks();
  const activeGroup = tracks.data?.find((g) => g.data.some((c) => (c.slug ?? c._id) === activeCourseId || c._id === activeCourseId))?._id;
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const isOpen = (id: string, index: number) => openGroups[id] ?? (activeGroup ? activeGroup === id : index === 0);

  return (
    <div className={`flex h-full flex-col ${inDrawer ? 'p-3' : 'p-5'}`}>
      {!inDrawer && (
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-2xl font-semibold text-ink">{t('shell.tracks')}</h2>
          {onCollapse && (
            <button
              type="button"
              onClick={onCollapse}
              aria-label={t('shell.tracksToggle')}
              aria-expanded={true}
              className="flex h-11 w-11 items-center justify-center rounded-pill bg-surface-2 text-muted hover:text-ink"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {tracks.isLoading && (
        <div className="space-y-3" aria-hidden="true">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      )}
      {tracks.isError && <ErrorState onRetry={() => tracks.refetch()} className="py-6" />}

      <nav aria-label={t('shell.tracks')} className="flex-1 overflow-y-auto">
        <ul className="space-y-1">
          {tracks.data?.map((group, gi) => {
            const Icon = GROUP_ICON[group.title.toLowerCase()] ?? BookMarked;
            const open = isOpen(group._id, gi);
            const containsActive = group._id === activeGroup;
            return (
              <li key={group._id} className={gi > 0 && gi === 1 ? 'mt-3 border-t border-line pt-3' : ''}>
                <button
                  type="button"
                  aria-expanded={open}
                  aria-controls={`track-group-${group._id}`}
                  onClick={() => setOpenGroups((s) => ({ ...s, [group._id]: !open }))}
                  className={`flex min-h-[52px] w-full items-center gap-3 rounded-xl px-2 text-left text-lg ${containsActive ? 'font-medium text-accent' : 'text-ink hover:bg-surface-2'}`}
                >
                  <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <span className="flex-1">{group.title}</span>
                  {open ? <ChevronUp className="h-4 w-4 text-muted" aria-hidden="true" /> : <ChevronDown className="h-4 w-4 text-muted" aria-hidden="true" />}
                </button>
                {open && (
                  <ul id={`track-group-${group._id}`} className="mb-2 mt-1 space-y-1">
                    {group.data.map((course, ci) => {
                      const id = course.slug ?? course._id;
                      const active = id === activeCourseId || course._id === activeCourseId;
                      return (
                        <li key={course._id}>
                          <button
                            type="button"
                            onClick={() => onSelect(id)}
                            aria-current={active ? 'page' : undefined}
                            className={`relative flex min-h-[48px] w-full items-center rounded-xl py-2 pl-6 pr-3 text-left text-base transition-colors duration-fast ${
                              active ? 'bg-accent-soft font-medium text-ink' : 'text-ink hover:bg-surface-2'
                            }`}
                          >
                            <span className={`absolute left-2 top-2 bottom-2 w-[3px] rounded-pill ${trackBar(ci)}`} aria-hidden="true" />
                            {course.title}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      </nav>

    </div>
  );
};
