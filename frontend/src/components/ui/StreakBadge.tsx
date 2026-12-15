import React from 'react';
import { Flame, Target } from 'lucide-react';

export interface StreakBadgeProps {
  streakDays: number;
  dailyWatched?: number;
  dailyTarget?: number;
}

export const StreakBadge: React.FC<StreakBadgeProps> = ({
  streakDays,
  dailyWatched,
  dailyTarget,
}) => (
  <div className="inline-flex flex-wrap items-center gap-2">
    <span className="inline-flex items-center gap-1.5 rounded-pill border border-transparent bg-warning-soft px-3 py-1 text-xs font-bold text-warning">
      <Flame className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
      {streakDays}-Day Streak
    </span>
    {typeof dailyWatched === 'number' && typeof dailyTarget === 'number' && (
      <span className="inline-flex items-center gap-1.5 rounded-pill border border-primary/20 bg-primary-tint px-3 py-1 text-xs font-semibold text-primary">
        <Target className="h-3.5 w-3.5" aria-hidden="true" />
        Goal: {dailyWatched}/{dailyTarget} videos today
      </span>
    )}
  </div>
);
