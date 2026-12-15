import React from 'react';

type BadgeTone = 'primary' | 'accent' | 'success' | 'warning' | 'danger' | 'indigo' | 'teal' | 'neutral' | 'solid';

export interface BadgeProps {
  tone?: BadgeTone;
  children: React.ReactNode;
  className?: string;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  primary: 'bg-accent-soft text-accent border-transparent',
  accent: 'bg-accent-soft text-accent border-transparent',
  solid: 'bg-accent text-on-accent border-transparent',
  success: 'bg-success-soft text-success border-transparent',
  warning: 'bg-warning-soft text-warning border-transparent',
  danger: 'bg-danger-soft text-danger border-transparent',
  indigo: 'bg-indigo-soft text-indigo border-transparent',
  teal: 'bg-teal-soft text-teal border-transparent',
  neutral: 'bg-surface-2 text-muted border-line',
};

export const Badge: React.FC<BadgeProps> = ({ tone = 'neutral', children, className = '' }) => (
  <span className={`inline-flex items-center gap-1 rounded-pill border px-2.5 py-0.5 text-xs font-medium ${TONE_CLASSES[tone]} ${className}`}>
    {children}
  </span>
);

/** Count chip, e.g. "32 videos". */
export const Chip: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className = '' }) => (
  <span className={`inline-flex items-center rounded-pill border border-line bg-surface-2 px-2.5 py-0.5 text-xs text-muted tabular ${className}`}>
    {children}
  </span>
);
