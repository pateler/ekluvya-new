/**
 * Page-pattern kit extracted from the approved Courses screen (/home/courses/...): every screen is built
 * from these pieces so it looks and behaves like that page. Tokens only; no screen gets bespoke styling.
 */
import React from 'react';
import { Link, useNavigate } from 'react-router';
import { ArrowLeft, Check, ChevronRight } from 'lucide-react';
import { Logo } from '@/components/brand/Logo';
import { IconButton } from './Button';

/** The Courses page's content card: rounded-3xl surface, hairline border, soft shadow (border-led in dark). */
export const PANEL = 'rounded-3xl border border-line bg-surface p-4 shadow-1 sm:p-6';

export const Panel: React.FC<React.HTMLAttributes<HTMLElement> & { as?: 'section' | 'div' | 'article' }> = ({ as: Tag = 'section', className = '', ...rest }) => (
  <Tag className={`${PANEL} ${className}`} {...rest} />
);

/** Round back button + eyebrow (uppercase, letter-spaced) + big title + actions, as in the chapter header. */
export const PageHeader: React.FC<{
  eyebrow?: string;
  title: string;
  subtitle?: string;
  back?: string | true;
  actions?: React.ReactNode;
  as?: 'h1' | 'h2';
}> = ({ eyebrow, title, subtitle, back, actions, as: H = 'h1' }) => {
  const navigate = useNavigate();
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="flex min-w-0 items-start gap-3">
        {back && (
          <IconButton label="Back" onClick={() => (back === true ? navigate(-1) : navigate(back))} className="mt-1 shrink-0">
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </IconButton>
        )}
        <div className="min-w-0">
          {eyebrow && <p className="eyebrow">{eyebrow}</p>}
          <H className="type-h2 text-ink">{title}</H>
          {subtitle && <p className="mt-1 max-w-2xl text-sm text-muted">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
};

/** Section title with optional count chip and badge (the provider-row heading). */
export const SectionHeading: React.FC<{ title: string; count?: string; badge?: string; actions?: React.ReactNode; id?: string }> = ({
  title,
  count,
  badge,
  actions,
  id,
}) => (
  <div className="mb-3 flex flex-wrap items-center gap-2">
    <h2 id={id} className="text-lg font-semibold text-ink">
      {title}
    </h2>
    {count && <span className="rounded-pill border border-line px-2.5 py-0.5 text-xs text-muted">{count}</span>}
    {badge && <span className="rounded-pill bg-accent px-2.5 py-0.5 text-xs font-semibold text-on-accent">{badge}</span>}
    {actions && <div className="ml-auto flex items-center gap-2">{actions}</div>}
  </div>
);

/** Large intro panel for marketing heroes: eyebrow, display title, copy, actions, optional media. */
export const HeroPanel: React.FC<{ eyebrow?: string; title: string; copy?: string; actions?: React.ReactNode; media?: React.ReactNode }> = ({
  eyebrow,
  title,
  copy,
  actions,
  media,
}) => (
  <Panel className="grid items-center gap-6 lg:grid-cols-12 lg:p-10">
    <div className={media ? 'lg:col-span-7' : 'lg:col-span-12'}>
      {eyebrow && <p className="eyebrow">{eyebrow}</p>}
      <h1 className="type-display mt-2 text-ink">{title}</h1>
      {copy && <p className="mt-3 max-w-xl text-base text-muted">{copy}</p>}
      {actions && <div className="mt-6 flex flex-wrap gap-3">{actions}</div>}
    </div>
    {media && <div className="lg:col-span-5">{media}</div>}
  </Panel>
);

export const FeatureCard: React.FC<{ icon?: React.ReactNode; title: string; children?: React.ReactNode }> = ({ icon, title, children }) => (
  <div className="rounded-2xl border border-line bg-surface p-5">
    {icon && <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-accent-soft text-accent">{icon}</span>}
    <h3 className="text-base font-semibold text-ink">{title}</h3>
    {children && <div className="mt-1 text-sm text-muted">{children}</div>}
  </div>
);

export const StatCard: React.FC<{ value: string; label: string; icon?: React.ReactNode }> = ({ value, label, icon }) => (
  <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-4">
    {icon && <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-accent-soft text-accent">{icon}</span>}
    <div>
      <p className="tabular text-2xl font-semibold text-ink">{value}</p>
      <p className="text-sm text-muted">{label}</p>
    </div>
  </div>
);

export const TestimonialCard: React.FC<{ quote: string; name: string; role?: string }> = ({ quote, name, role }) => (
  <figure className="flex h-full flex-col rounded-2xl border border-line bg-surface p-5">
    <blockquote className="flex-1 text-sm text-ink">“{quote}”</blockquote>
    <figcaption className="mt-4 text-sm">
      <span className="font-semibold text-ink">{name}</span>
      {role && <span className="text-muted"> · {role}</span>}
    </figcaption>
  </figure>
);

/** Auth/form card: stacked logo, title, helper, fields, primary action, secondary link. */
export const FormCard: React.FC<{ title: string; helper?: string; children: React.ReactNode; footer?: React.ReactNode; logo?: boolean }> = ({
  title,
  helper,
  children,
  footer,
  logo = true,
}) => (
  <Panel className="w-full max-w-md sm:p-8">
    {logo && (
      <div className="mb-5 flex justify-center">
        <Logo variant="stacked" height={72} linked />
      </div>
    )}
    <h1 className="type-h2 text-center text-ink">{title}</h1>
    {helper && <p className="mt-1 text-center text-sm text-muted">{helper}</p>}
    <div className="mt-6 space-y-4">{children}</div>
    {footer && <div className="mt-6 text-center text-sm text-muted">{footer}</div>}
  </Panel>
);

export const FIELD = 'min-h-tap w-full rounded-2xl border border-line bg-canvas px-4 text-sm text-ink placeholder:text-muted';

/** Label + control + hint/error, accessible by id. */
export const Field: React.FC<{ id: string; label: string; hint?: string; error?: string; children: React.ReactElement<{ id?: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean }> }> = ({
  id,
  label,
  hint,
  error,
  children,
}) => (
  <div>
    <label htmlFor={id} className="text-xs font-semibold text-ink">
      {label}
    </label>
    <div className="mt-1">
      {React.cloneElement(children, { id, 'aria-describedby': error || hint ? `${id}-help` : undefined, 'aria-invalid': error ? true : undefined })}
    </div>
    {(error || hint) && (
      <p id={`${id}-help`} className={`mt-1 text-xs ${error ? 'text-danger' : 'text-muted'}`} role={error ? 'alert' : undefined}>
        {error ?? hint}
      </p>
    )}
  </div>
);

/** One-time-code input: numeric, autocomplete one-time-code, monospace-free tabular digits. */
export const OtpInput: React.FC<{ id: string; value: string; onChange: (v: string) => void; length?: number }> = ({ id, value, onChange, length = 6 }) => (
  <input
    id={id}
    inputMode="numeric"
    autoComplete="one-time-code"
    pattern="[0-9]*"
    maxLength={length}
    value={value}
    onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, length))}
    className={`${FIELD} tabular text-center text-lg tracking-[0.5em]`}
  />
);

export const Breadcrumbs: React.FC<{ items: { label: string; to?: string }[] }> = ({ items }) => (
  <nav aria-label="Breadcrumb" className="text-sm text-muted">
    <ol className="flex flex-wrap items-center gap-1">
      {items.map((it, i) => (
        <li key={it.label} className="flex items-center gap-1">
          {i > 0 && <ChevronRight className="h-4 w-4" aria-hidden="true" />}
          {it.to && i < items.length - 1 ? (
            <Link to={it.to} className="hover:text-ink">
              {it.label}
            </Link>
          ) : (
            <span aria-current={i === items.length - 1 ? 'page' : undefined} className={i === items.length - 1 ? 'text-ink' : ''}>
              {it.label}
            </span>
          )}
        </li>
      ))}
    </ol>
  </nav>
);

/** Call-to-action band (accent-soft surface, one primary action). */
export const CtaBand: React.FC<{ title: string; copy?: string; action: React.ReactNode }> = ({ title, copy, action }) => (
  <section className="flex flex-col items-start justify-between gap-4 rounded-3xl border border-line bg-accent-soft p-6 sm:flex-row sm:items-center sm:p-8">
    <div>
      <h2 className="type-h3 text-ink">{title}</h2>
      {copy && <p className="mt-1 text-sm text-muted">{copy}</p>}
    </div>
    {action}
  </section>
);

/** Numbered steps on the dashed-path motif of the chapter journey. */
export const Stepper: React.FC<{ steps: string[]; current: number }> = ({ steps, current }) => (
  <ol className="flex items-center gap-2" aria-label="Progress">
    {steps.map((s, i) => {
      const done = i < current;
      const active = i === current;
      return (
        <li key={s} className="flex flex-1 items-center gap-2" aria-current={active ? 'step' : undefined}>
          <span
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-pill border-2 text-xs font-semibold ${
              done ? 'border-accent bg-accent text-on-accent' : active ? 'border-accent text-accent' : 'border-line text-muted'
            }`}
          >
            {done ? <Check className="h-4 w-4" aria-hidden="true" /> : String(i + 1).padStart(2, '0')}
          </span>
          <span className={`hidden text-xs sm:inline ${active ? 'font-semibold text-ink' : 'text-muted'}`}>{s}</span>
          {i < steps.length - 1 && <span className="h-px flex-1 border-t-2 border-dashed border-line" aria-hidden="true" />}
        </li>
      );
    })}
  </ol>
);
