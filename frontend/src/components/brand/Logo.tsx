import React from 'react';
import { Link } from 'react-router';

/**
 * The real Ekluvya logo (brand PNGs in public/; never redraw or recolour it).
 *  - mark:       the "E" house mark alone (rail, small spaces, loaders)
 *  - horizontal: mark + EKLUVYA wordmark in a row (marketing nav, footer, print views)
 *  - stacked:    mark over the wordmark (auth cards, splash, 404/error pages)
 * The gradient artwork reads on both themes, so one file serves light and dark (documented in LOGO.md).
 */
const ASSETS = {
  mark: { src: '/brand/ekluvya-mark.png', width: 134, height: 146 },
  horizontal: { src: '/images/ekluvya-logo-horizontal.png', width: 652, height: 160 },
  stacked: { src: '/images/ekluvya-logo-stacked.png', width: 224, height: 229 },
} as const;

export type LogoVariant = keyof typeof ASSETS;

export const Logo: React.FC<{
  variant?: LogoVariant;
  /** Rendered height in px; width follows the artwork's aspect ratio. */
  height?: number;
  /** Wrap in a link to "/" (with an accessible name). */
  linked?: boolean;
  className?: string;
}> = ({ variant = 'horizontal', height = 36, linked = false, className = '' }) => {
  const a = ASSETS[variant];
  const width = Math.round((a.width / a.height) * height);
  const img = (
    <img
      src={a.src}
      width={width}
      height={height}
      alt={linked ? '' : 'Ekluvya'}
      decoding="async"
      className={`block h-auto max-w-none select-none ${className}`}
      style={{ height, width }}
      draggable={false}
      data-logo={variant}
    />
  );
  return linked ? (
    <Link to="/" aria-label="Ekluvya home" className="inline-flex shrink-0 rounded-xl">
      {img}
    </Link>
  ) : (
    img
  );
};
