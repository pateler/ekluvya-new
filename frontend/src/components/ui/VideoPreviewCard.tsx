import React from 'react';
import { CheckCircle2, Clock, Lock, Play, Star } from 'lucide-react';
import { Badge } from './Badge';

export interface VideoPreviewCardProps {
  title: string;
  teacherName?: string;
  durationLabel: string;
  thumbnailUrl?: string;
  isFree?: boolean;
  progressPercent?: number;
  completed?: boolean;
  rating?: number;
  onPlay?: () => void;
}

export const VideoPreviewCard: React.FC<VideoPreviewCardProps> = ({
  title,
  teacherName,
  durationLabel,
  thumbnailUrl,
  isFree = false,
  progressPercent,
  completed = false,
  rating,
  onPlay,
}) => {
  return (
    <article className="group overflow-hidden rounded-card border border-borderc bg-surface shadow-card transition-all hover:-translate-y-0.5 hover:shadow-elevated">
      <button
        type="button"
        onClick={onPlay}
        className="relative block aspect-video w-full overflow-hidden bg-media text-left"
      >
        <span className="sr-only">Play {title}</span>
        {thumbnailUrl ? (
          <img
            src={thumbnailUrl}
            alt={title}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-media text-on-media/90">
            <Play className="h-10 w-10" aria-hidden="true" />
          </div>
        )}
        <div className="absolute inset-0 bg-linear-to-t from-media/60 via-transparent to-transparent" />
        <div className="absolute left-3 top-3 flex items-center gap-1.5">
          {isFree ? (
            <Badge tone="success">Free Preview</Badge>
          ) : (
            <Badge tone="neutral">
              <Lock className="h-3 w-3" aria-hidden="true" /> Pro
            </Badge>
          )}
          {completed && (
            <Badge tone="primary">
              <CheckCircle2 className="h-3 w-3" aria-hidden="true" /> Watched
            </Badge>
          )}
        </div>
        <span className="absolute bottom-3 right-3 inline-flex items-center gap-1 rounded-md bg-media/85 px-2 py-0.5 text-xs font-medium text-on-media">
          <Clock className="h-3 w-3" aria-hidden="true" />
          {durationLabel}
        </span>
        <span className="absolute bottom-3 left-3 flex h-10 w-10 items-center justify-center rounded-full bg-surface/95 text-primary shadow-md transition-transform group-hover:scale-110">
          <Play className="h-4 w-4 fill-current" aria-hidden="true" />
        </span>
      </button>

      {typeof progressPercent === 'number' && progressPercent > 0 && (
        <div
          className="h-1.5 w-full bg-surface-muted"
          role="progressbar"
          aria-valuenow={progressPercent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`Progress ${progressPercent}%`}
        >
          <div
            className="h-full bg-primary transition-all"
            style={{ width: `${Math.min(100, Math.max(0, progressPercent))}%` }}
          />
        </div>
      )}

      <div className="p-4">
        <p className="line-clamp-2 text-base font-bold text-ink">{title}</p>
        <div className="mt-2 flex items-center justify-between gap-2 text-xs text-ink-muted">
          <span>{teacherName || 'Ekluvya Faculty'}</span>
          {typeof rating === 'number' && (
            <span className="inline-flex items-center gap-1 font-semibold text-warning">
              <Star className="h-3.5 w-3.5 fill-current text-accent-vivid" aria-hidden="true" />
              {rating.toFixed(1)}
            </span>
          )}
        </div>
      </div>
    </article>
  );
};
