import React from 'react';
import { Link, type LinkProps } from 'react-router';

type ButtonVariant = 'primary' | 'secondary' | 'accent' | 'ghost' | 'outline' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg' | 'icon';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  isLoading?: boolean;
}

// Accent is used sparingly: primary CTAs and active states only.
export const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: 'bg-accent text-on-accent hover:bg-accent-hover shadow-1',
  secondary: 'bg-ink text-canvas hover:opacity-90 shadow-1',
  accent: 'bg-accent-soft text-accent hover:bg-accent hover:text-on-accent',
  outline: 'bg-surface text-ink border border-line hover:border-accent hover:text-accent',
  ghost: 'bg-transparent text-ink hover:bg-surface-2',
  danger: 'bg-danger text-on-accent hover:opacity-90',
};

export const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-[40px] px-4 py-1.5 text-sm',
  md: 'min-h-tap px-5 py-2.5 text-sm sm:text-base',
  lg: 'min-h-[52px] px-7 py-3 text-base',
  icon: 'h-11 w-11 p-0',
};

export const buttonClasses = (
  variant: ButtonVariant = 'primary',
  size: ButtonSize = 'md',
  fullWidth = false,
  className = '',
) =>
  `inline-flex items-center justify-center gap-2 rounded-pill font-semibold transition-colors duration-base ease-ek disabled:cursor-not-allowed disabled:opacity-50 ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${fullWidth ? 'w-full' : ''} ${className}`;

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    { variant = 'primary', size = 'md', fullWidth = false, isLoading = false, className = '', children, disabled, ...rest },
    ref,
  ) => (
    <button
      ref={ref}
      disabled={disabled || isLoading}
      aria-busy={isLoading || undefined}
      className={buttonClasses(variant, size, fullWidth, className)}
      {...rest}
    >
      {isLoading && (
        <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
      )}
      {children}
    </button>
  ),
);
Button.displayName = 'Button';

export interface ButtonLinkProps extends LinkProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
}

/** A router <Link> that looks like a Button. */
export const ButtonLink: React.FC<ButtonLinkProps> = ({ variant = 'primary', size = 'md', fullWidth, className = '', ...rest }) => (
  <Link className={buttonClasses(variant, size, fullWidth, className)} {...rest} />
);

/** Round icon-only button (prev/next, back, close). `label` is required for screen readers. */
export const IconButton = React.forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string; tone?: 'plain' | 'accent' | 'surface' }
>(({ label, tone = 'surface', className = '', children, type = 'button', ...rest }, ref) => {
  const toneClass =
    tone === 'accent'
      ? 'bg-accent text-on-accent hover:bg-accent-hover'
      : tone === 'plain'
        ? 'text-muted hover:bg-surface-2 hover:text-ink'
        : 'border border-line bg-surface text-ink hover:bg-surface-2';
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-pill transition-colors duration-fast disabled:cursor-not-allowed disabled:opacity-40 ${toneClass} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
});
IconButton.displayName = 'IconButton';
