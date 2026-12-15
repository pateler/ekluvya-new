import React, { useState } from 'react';
import { Link } from 'react-router';
import { Check, Play } from 'lucide-react';
import { Skeleton } from './Toast';
import { useT } from '@/i18n';

export interface VideoCardData {
  id: string;
  title: string;
  durationSec: number;
  /** Watched position as 0–100 (F1). */
  progressPct?: number;
  completed?: boolean;
  thumbnailUrl?: string;
  provider?: string;
  href: string;
}

export const formatDuration = (sec: number) => {
  const s = Math.max(0, Math.round(sec || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
};

/** Spec card: 16:9 thumbnail, duration chip, thin accent progress bar, 2-line title. */
export const VideoCard: React.FC<{ video: VideoCardData; className?: string; onOpen?: () => void }> = ({ video, className = '', onOpen }) => {
  const pct = Math.max(0, Math.min(100, video.progressPct ?? 0));
  const { t } = useT();
  const [imgFailed, setImgFailed] = useState(false); // missing CDN image → designed placeholder art
  const status = video.completed ? t('common.card.watched') : pct > 0 ? t('common.card.percent', { n: Math.round(pct) }) : '';
  return (
    <Link
      to={video.href}
      onClick={onOpen}
      className={`group block rounded-2xl focus-visible:outline-offset-4 ${className}`}
      aria-label={`${video.title}, ${formatDuration(video.durationSec)}${status ? `, ${status}` : ''}`}
    >
      <div className="relative aspect-video overflow-hidden rounded-2xl border border-line bg-media">
        {video.thumbnailUrl && !imgFailed ? (
          <img
            src={video.thumbnailUrl}
            onError={() => setImgFailed(true)}
            alt=""
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover transition-transform duration-slow ease-ek group-hover:scale-[1.03]"
          />
        ) : (
          <div className="ek-thumb-art flex h-full w-full items-end p-3" aria-hidden="true">
            <span className="line-clamp-2 max-w-[75%] text-sm font-semibold uppercase leading-tight tracking-wide text-ink/80">{video.title}</span>
          </div>
        )}
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 transition-opacity duration-base group-hover:opacity-100 group-focus-visible:opacity-100" aria-hidden="true">
          <span className="flex h-11 w-11 items-center justify-center rounded-pill bg-accent text-on-accent shadow-3">
            <Play className="ml-0.5 h-5 w-5" />
          </span>
        </span>
        {video.completed && (
          <span className="absolute left-2 top-2 flex h-6 w-6 items-center justify-center rounded-pill bg-success text-on-accent shadow-2" aria-hidden="true">
            <Check className="h-4 w-4" strokeWidth={3} />
          </span>
        )}
        <span className="absolute bottom-2.5 right-2 rounded-lg bg-media/85 px-1.5 py-0.5 text-xs font-medium text-on-media tabular" aria-hidden="true">
          {formatDuration(video.durationSec)}
        </span>
        {pct > 0 && (
          <span className="absolute inset-x-0 bottom-0 h-1 bg-media/40" aria-hidden="true">
            <span className="block h-full bg-accent-vivid" style={{ width: `${video.completed ? 100 : pct}%` }} />
          </span>
        )}
      </div>
      <p className="mt-2 line-clamp-2 text-sm leading-snug text-ink group-hover:text-accent">{video.title}</p>
    </Link>
  );
};

export const VideoCardSkeleton: React.FC = () => (
  <div aria-hidden="true">
    <Skeleton className="aspect-video w-full rounded-2xl" />
    <Skeleton className="mt-2 h-4 w-4/5" />
  </div>
);
