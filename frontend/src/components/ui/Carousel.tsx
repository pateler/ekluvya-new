import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useT } from '@/i18n';
import { IconButton } from './Button';

/** Prev (plain) / next (accent) controls for a scroll container. */
export function useCarousel() {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: false });

  const update = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    setEdges({ start: el.scrollLeft <= 4, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 });
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    update();
    el.addEventListener('scroll', update, { passive: true });
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    ro?.observe(el);
    return () => {
      el.removeEventListener('scroll', update);
      ro?.disconnect();
    };
  }, [update]);

  const scroll = (dir: 1 | -1) => {
    const el = ref.current;
    if (!el) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollBy({ left: dir * el.clientWidth * 0.85, behavior: reduce ? 'auto' : 'smooth' });
  };

  return { ref, edges, prev: () => scroll(-1), next: () => scroll(1) };
}

export const CarouselControls: React.FC<{ carousel: ReturnType<typeof useCarousel>; label: string }> = ({ carousel, label }) => {
  const { t } = useT();
  return (
    <div className="flex shrink-0 items-center gap-1">
      <IconButton label={`${t('common.previous')}: ${label}`} tone="plain" onClick={carousel.prev} disabled={carousel.edges.start}>
        <ChevronLeft className="h-5 w-5" aria-hidden="true" />
      </IconButton>
      <IconButton label={`${t('common.next')}: ${label}`} tone="accent" onClick={carousel.next} disabled={carousel.edges.end}>
        <ChevronRight className="h-5 w-5" aria-hidden="true" />
      </IconButton>
    </div>
  );
};

/** Snap-scrolling track. Focusable (arrow keys scroll natively); items are `<li>` children. */
export const CarouselTrack: React.FC<{
  carousel: ReturnType<typeof useCarousel>;
  label: string;
  children: React.ReactNode;
  className?: string;
}> = ({ carousel, label, children, className = '' }) => (
  <div
    ref={carousel.ref}
    tabIndex={0}
    role="region"
    aria-label={label}
    className={`no-scrollbar -mx-1 snap-x snap-mandatory overflow-x-auto scroll-px-1 px-1 pb-1 ${className}`}
  >
    <ul className="flex gap-4">{children}</ul>
  </div>
);
