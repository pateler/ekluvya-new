import React from 'react';

export interface ProgressRingProps {
  percent: number;
  size?: number;
  strokeWidth?: number;
  label?: string;
  /** Centre content; defaults to "NN%". Pass null to hide. */
  children?: React.ReactNode;
  tone?: 'accent' | 'success' | 'indigo' | 'teal';
}

const TONE = { accent: 'text-accent-vivid', success: 'text-success', indigo: 'text-indigo', teal: 'text-teal' };

export const ProgressRing: React.FC<ProgressRingProps> = ({ percent, size = 56, strokeWidth = 5, label, children, tone = 'accent' }) => {
  const clamped = Math.max(0, Math.min(100, Math.round(percent || 0)));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
      role="progressbar"
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label || `${clamped}% complete`}
    >
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="currentColor" strokeWidth={strokeWidth} className="text-line" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          className={`${TONE[tone]} transition-[stroke-dashoffset] duration-slow ease-ek`}
        />
      </svg>
      {children !== null && (
        <span className="absolute text-xs font-semibold text-ink tabular">{children ?? `${clamped}%`}</span>
      )}
    </div>
  );
};

/** Thin linear progress bar (video cards, chapter %). */
export const ProgressBar: React.FC<{ percent: number; label?: string; className?: string; tone?: 'accent' | 'success' }> = ({
  percent,
  label,
  className = '',
  tone = 'accent',
}) => {
  const clamped = Math.max(0, Math.min(100, Math.round(percent || 0)));
  return (
    <div
      role="progressbar"
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label || `${clamped}% complete`}
      className={`h-1.5 w-full overflow-hidden rounded-pill bg-line ${className}`}
    >
      <div
        className={`h-full rounded-pill ${tone === 'success' ? 'bg-success' : 'bg-accent-vivid'} transition-[width] duration-slow ease-ek`}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
};
