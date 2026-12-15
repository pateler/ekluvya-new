import React, { useState } from 'react';
import { PlanCard } from './Card';

export interface PricingPlanInput {
  slug: string;
  name: string;
  tier: 'free' | 'individual' | 'family' | 'enterprise';
  monthlyInr?: number;
  quarterlyInr?: number;
  yearlyInr?: number;
  priceTodoNote?: string;
  description: string;
  features: string[];
  highlighted?: boolean;
}

export interface PricingTableProps {
  plans: PricingPlanInput[];
  onSelectPlan?: (slug: string, cycle: 'monthly' | 'quarterly' | 'yearly') => void;
}

export const PricingTable: React.FC<PricingTableProps> = ({ plans, onSelectPlan }) => {
  const [cycle, setCycle] = useState<'monthly' | 'quarterly' | 'yearly'>('yearly');

  const formatPrice = (plan: PricingPlanInput) => {
    if (plan.tier === 'free') return '₹0';
    if (plan.tier === 'enterprise') return 'Custom';
    const val =
      cycle === 'monthly'
        ? plan.monthlyInr
        : cycle === 'quarterly'
          ? plan.quarterlyInr
          : plan.yearlyInr;
    return val ? `₹${val.toLocaleString('en-IN')}` : '₹—';
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-center">
        <div
          role="tablist"
          aria-label="Billing cycle"
          className="inline-flex rounded-pill border border-borderc bg-surface p-1 shadow-xs"
        >
          {(['monthly', 'quarterly', 'yearly'] as const).map((c) => (
            <button
              key={c}
              type="button"
              role="tab"
              aria-selected={cycle === c}
              onClick={() => setCycle(c)}
              className={`min-h-[38px] rounded-pill px-4 py-1.5 text-xs font-bold capitalize transition-colors sm:text-sm ${
                cycle === c ? 'bg-primary text-on-accent' : 'text-ink-muted hover:text-ink'
              }`}
            >
              {c === 'yearly' ? 'Yearly (Best Value)' : c}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-4">
        {plans.map((p) => (
          <PlanCard
            key={p.slug}
            name={p.name}
            badge={p.highlighted ? '7-Day Free Trial' : undefined}
            priceLabel={formatPrice(p)}
            subLabel={
              p.tier === 'free'
                ? 'Forever free starter'
                : p.tier === 'enterprise'
                  ? 'Per-student school volume pricing'
                  : `+ 18% GST • ${cycle}${p.priceTodoNote ? ` (${p.priceTodoNote})` : ''}`
            }
            description={p.description}
            features={p.features}
            highlighted={p.highlighted}
            ctaLabel={
              p.tier === 'enterprise'
                ? 'Request School Demo'
                : p.tier === 'free'
                  ? 'Explore Free Lessons'
                  : 'Choose plan'
            }
            onSelect={() => onSelectPlan?.(p.slug, cycle)}
          />
        ))}
      </div>
    </div>
  );
};
