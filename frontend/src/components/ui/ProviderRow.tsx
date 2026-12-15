import React from 'react';
import { useT } from '@/i18n';
import { Badge, Chip } from './Badge';
import { CarouselControls, CarouselTrack, useCarousel } from './Carousel';
import { Stars } from './Icons';
import { VideoCard, VideoCardSkeleton, type VideoCardData } from './VideoCard';
import { Skeleton } from './Toast';

export interface ProviderRowData {
  id: string;
  name: string;
  videoCount: number;
  badge?: 'most_watched' | 'most_loved' | 'recommended';
  rating?: number;
  ratingCount?: number;
  videos: VideoCardData[];
}

const BADGE_LABEL = { most_watched: 'common.badge.mostWatched', most_loved: 'common.badge.mostLoved', recommended: 'common.badge.recommended' } as const;

/** Spec row: provider name · "32 videos" · badge · rating · prev/next, then a snap carousel of VideoCards. */
export const ProviderRow: React.FC<{ provider: ProviderRowData; headingLevel?: 'h2' | 'h3'; onRate?: () => void }> = ({
  provider,
  headingLevel = 'h3',
  onRate,
}) => {
  const { t } = useT();
  const carousel = useCarousel();
  const Heading = headingLevel;
  const ratingText =
    provider.ratingCount === 1 ? t('common.rating1', { n: 1 }) : t('common.ratings', { n: provider.ratingCount ?? 0 });

  return (
    <section aria-labelledby={`provider-${provider.id}`} className="py-3">
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <Heading id={`provider-${provider.id}`} className="text-lg font-semibold text-ink sm:text-xl">
          {provider.name}
        </Heading>
        <Chip>{t('common.videos', { n: provider.videoCount })}</Chip>
        {provider.badge && <Badge tone="solid">{t(BADGE_LABEL[provider.badge])}</Badge>}
        {provider.rating !== undefined && (
          <button
            type="button"
            onClick={onRate}
            disabled={!onRate}
            className="inline-flex min-h-[32px] items-center gap-1.5 rounded-pill text-sm disabled:cursor-default"
            aria-label={`${t('common.ratingOutOf', { value: provider.rating.toFixed(1) })} ${ratingText}`}
          >
            <span className="font-semibold text-accent tabular">{provider.rating.toFixed(1)}</span>
            <Stars value={provider.rating} />
            <span className="text-muted tabular">{ratingText}</span>
          </button>
        )}
        <div className="ml-auto">
          <CarouselControls carousel={carousel} label={provider.name} />
        </div>
      </div>
      <CarouselTrack carousel={carousel} label={provider.name}>
        {provider.videos.map((video) => (
          <li key={video.id} className="w-[72vw] shrink-0 snap-start sm:w-[264px] xl:w-[calc((100%-4rem)/5)]">
            <VideoCard video={video} />
          </li>
        ))}
      </CarouselTrack>
    </section>
  );
};

export const ProviderRowSkeleton: React.FC = () => (
  <div className="py-3" aria-hidden="true">
    <div className="mb-3 flex items-center gap-3">
      <Skeleton className="h-6 w-28" />
      <Skeleton className="h-5 w-20 rounded-pill" />
      <Skeleton className="h-5 w-32" />
    </div>
    <div className="flex gap-4 overflow-hidden">
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className="w-[72vw] shrink-0 sm:w-[264px]">
          <VideoCardSkeleton />
        </div>
      ))}
    </div>
  </div>
);
