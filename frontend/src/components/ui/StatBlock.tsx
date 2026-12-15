import React from 'react';

export interface StatBlockProps {
  label: string;
  value: string | number;
  detail?: string;
  icon?: React.ReactNode;
  tone?: 'accent' | 'indigo' | 'teal' | 'success' | 'warning';
}

const ICON_TONE = {
  accent: 'bg-accent-soft text-accent',
  indigo: 'bg-indigo-soft text-indigo',
  teal: 'bg-teal-soft text-teal',
  success: 'bg-success-soft text-success',
  warning: 'bg-warning-soft text-warning',
};

export const StatBlock: React.FC<StatBlockProps> = ({ label, value, detail, icon, tone = 'accent' }) => (
  <div className="rounded-2xl border border-line bg-surface p-5 shadow-1">
    <div className="flex items-center justify-between gap-3">
      <span className="text-xs font-medium uppercase tracking-wider text-muted">{label}</span>
      {icon && <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${ICON_TONE[tone]}`}>{icon}</span>}
    </div>
    <p className="mt-2 text-3xl font-semibold tracking-tight text-ink tabular">{value}</p>
    {detail && <p className="mt-1 text-sm text-muted">{detail}</p>}
  </div>
);
