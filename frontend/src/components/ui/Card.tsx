import React from 'react';
import { Check } from 'lucide-react';
import { Badge } from './Badge';
import { Button } from './Button';

export interface PlanCardProps {
  name: string;
  badge?: string;
  priceLabel: string;
  subLabel?: string;
  description: string;
  features: string[];
  ctaLabel: string;
  highlighted?: boolean;
  onSelect?: () => void;
}

export const PlanCard: React.FC<PlanCardProps> = ({
  name,
  badge,
  priceLabel,
  subLabel,
  description,
  features,
  ctaLabel,
  highlighted = false,
  onSelect,
}) => (
  <article
    className={`flex flex-col justify-between rounded-card border p-6 shadow-card ${
      highlighted
        ? 'border-primary bg-surface ring-2 ring-primary/20'
        : 'border-borderc bg-surface'
    }`}
  >
    <div>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-lg font-bold text-primary">{name}</h3>
        {badge && <Badge tone={highlighted ? 'accent' : 'neutral'}>{badge}</Badge>}
      </div>
      <p className="mt-3 text-3xl font-bold text-ink">{priceLabel}</p>
      {subLabel && <p className="mt-0.5 text-xs text-ink-muted">{subLabel}</p>}
      <p className="mt-3 text-sm text-ink-muted">{description}</p>
      <ul className="mt-5 space-y-2.5 text-sm text-ink">
        {features.map((f) => (
          <li key={f} className="flex items-start gap-2">
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
            <span>{f}</span>
          </li>
        ))}
      </ul>
    </div>
    <div className="mt-6">
      <Button
        variant={highlighted ? 'primary' : 'outline'}
        fullWidth
        onClick={onSelect}
      >
        {ctaLabel}
      </Button>
    </div>
  </article>
);
