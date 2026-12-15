import { Logo } from '@/components/brand/Logo';
import React from 'react';
import { Atom, BookOpen, Calculator, Dna, FlaskConical, Globe2, Languages, Leaf, Sigma } from 'lucide-react';

/** Ekluvya mark: an open book drawn in the accent token (inline SVG, no external asset). */
/** The real brand mark (see components/brand/Logo). `className` sizes it via height classes such as h-9/h-10. */
export const LogoMark: React.FC<{ className?: string; title?: string }> = ({ className = 'h-9 w-9' }) => {
  const px = Number(/\bh-(\d+)\b/.exec(className)?.[1] ?? 9) * 4;
  return <Logo variant="mark" height={px} />;
};

const SUBJECT_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  maths: Sigma,
  mathematics: Sigma,
  math: Sigma,
  physics: Atom,
  chemistry: FlaskConical,
  biology: Dna,
  science: Leaf,
  english: Languages,
  hindi: Languages,
  tamil: Languages,
  telugu: Languages,
  kannada: Languages,
  malayalam: Languages,
  marathi: Languages,
  sanskrit: Languages,
  'social-science': Globe2,
  accounts: Calculator,
};

/** Icon by subject title (old data: slugs are not always right), then by slug, else a book. */
export const SubjectIcon: React.FC<{ subject: string; fallback?: string; className?: string }> = ({ subject, fallback, className = 'h-7 w-7' }) => {
  const key = (s?: string) => s?.trim().toLowerCase().replace(/[\s_]+/g, '-').replace(/-\d+$/, '');
  const Icon = SUBJECT_ICONS[key(subject) ?? ''] ?? SUBJECT_ICONS[key(fallback) ?? ''] ?? BookOpen;
  return <Icon className={className} aria-hidden="true" />;
};

/** 5 stars; decorative (the numeric value is always printed next to it). */
export const Stars: React.FC<{ value: number; className?: string }> = ({ value, className = '' }) => (
  <span className={`inline-flex items-center gap-0.5 text-accent-vivid ${className}`} aria-hidden="true">
    {[0, 1, 2, 3, 4].map((i) => {
      const fill = Math.max(0, Math.min(1, value - i));
      return (
        <svg key={i} viewBox="0 0 20 20" className="h-3.5 w-3.5">
          <defs>
            <linearGradient id={`star-${i}-${Math.round(fill * 100)}`}>
              <stop offset={`${fill * 100}%`} stopColor="currentColor" />
              <stop offset={`${fill * 100}%`} stopColor="var(--ek-line)" />
            </linearGradient>
          </defs>
          <path
            d="M10 1.6l2.5 5.3 5.8.7-4.3 4 1.1 5.8L10 14.6l-5.1 2.8 1.1-5.8-4.3-4 5.8-.7L10 1.6z"
            fill={`url(#star-${i}-${Math.round(fill * 100)})`}
          />
        </svg>
      );
    })}
  </span>
);
