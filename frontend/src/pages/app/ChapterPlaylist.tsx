import React from 'react';
import { Link } from 'react-router';
import { Lock, Play } from 'lucide-react';
import type { ProviderChannel } from '@/api/types';
import { useL } from '@/pages/account/ui';

export type PlaylistVideo = ProviderChannel['data'][number];

/** The old player's list: the videos of the playing video's partner in this chapter. */
export const rowFor = (channels: ProviderChannel[], videoId: string) => channels.find((c) => c.data.some((v) => v._id === videoId));
/** Next playable video after this one, if the server did not lock it. */
export const nextAfter = (videos: PlaylistVideo[], videoId: string) => {
  const next = videos[videos.findIndex((v) => v._id === videoId) + 1];
  return next && !(next.is_locked && !next.is_free_preview) ? next : undefined;
};

export const ChapterPlaylist: React.FC<{ title: string; videos: PlaylistVideo[]; current: string; onLocked: (id: string) => void }> = ({ title, videos, current, onLocked }) => {
  const l = useL();
  return (
    <section aria-labelledby="playlist-title" className="mt-6 rounded-3xl border border-line bg-surface p-4">
      <h2 id="playlist-title" className="text-base font-semibold text-ink">
        {l('More in this chapter', 'इस अध्याय में और')} <span className="font-normal text-muted">· {title}</span>
      </h2>
      <ol className="mt-3 space-y-1">
        {videos.map((v, i) => {
          const locked = !!v.is_locked && !v.is_free_preview;
          const on = v._id === current;
          return (
            <li key={v._id}>
              <Link
                to={locked ? '/subscription' : `/app/watch/v/${v._id}`}
                onClick={locked ? () => onLocked(v._id) : undefined}
                aria-current={on ? 'true' : undefined}
                className={`flex min-h-tap items-center gap-3 rounded-2xl px-3 py-2 text-sm ${on ? 'bg-accent-soft text-ink' : 'text-ink hover:bg-surface-2'}`}
              >
                <span className="w-5 shrink-0 text-center text-muted tabular">{on ? <Play className="h-4 w-4 text-accent" aria-hidden="true" /> : i + 1}</span>
                <span className="min-w-0 flex-1 truncate">{v.title}</span>
                {locked && <Lock className="h-4 w-4 shrink-0 text-muted" aria-label={l('Locked', 'लॉक')} />}
                <span className="shrink-0 text-xs text-muted tabular">{v.video_duration}</span>
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
};
