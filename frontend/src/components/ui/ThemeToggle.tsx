import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { useThemeStore } from '@/theme/theme';
import { useT } from '@/i18n';

/** Sun/moon switch. aria-pressed = dark theme on. Persists to cookie `ek-theme` + localStorage. */
export const ThemeToggle: React.FC<{ className?: string; compact?: boolean }> = ({ className = '', compact }) => {
  const { resolved, toggle } = useThemeStore();
  const { t } = useT();
  const dark = resolved === 'dark';

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={dark}
      aria-label={t('shell.themeDark')}
      title={dark ? t('shell.themeToLight') : t('shell.themeToDark')}
      data-testid="theme-toggle"
      className={`group relative inline-flex min-h-tap min-w-tap items-center justify-center rounded-pill border border-line bg-surface text-ink transition-colors duration-base ease-ek hover:bg-surface-2 ${className}`}
    >
      {compact ? (
        dark ? <Moon className="h-5 w-5" aria-hidden="true" /> : <Sun className="h-5 w-5" aria-hidden="true" />
      ) : (
        <span className="relative mx-1.5 flex h-7 w-[52px] items-center rounded-pill bg-surface-2 px-1" aria-hidden="true">
          <Sun className={`absolute left-1.5 h-4 w-4 ${dark ? 'text-muted' : 'text-accent'}`} />
          <Moon className={`absolute right-1.5 h-4 w-4 ${dark ? 'text-accent' : 'text-muted'}`} />
          <span
            className={`relative z-10 h-5 w-5 rounded-pill bg-surface shadow-2 ring-1 ring-line transition-transform duration-base ease-ek ${
              dark ? 'translate-x-[24px]' : 'translate-x-0'
            }`}
          />
        </span>
      )}
    </button>
  );
};
