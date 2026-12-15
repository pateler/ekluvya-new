import React from 'react';
import { Languages } from 'lucide-react';
import { useAppStore } from '@/stores/useAppStore';
import { useT } from '@/i18n';

/** EN / हिन्दी segmented switch. Updates <html lang> and the `ek_lang` cookie (via the store). */
export const LanguageSwitcher: React.FC<{ className?: string }> = ({ className = '' }) => {
  const { language, setLanguage } = useAppStore();
  const { t } = useT();

  const choose = (lang: 'en' | 'hi') => {
    setLanguage(lang);
    if (typeof document !== 'undefined') document.documentElement.lang = lang;
  };

  return (
    <div
      role="group"
      aria-label={t('shell.language')}
      className={`inline-flex min-h-tap items-center gap-0.5 rounded-pill border border-line bg-surface p-1 text-xs font-medium ${className}`}
    >
      <Languages className="ml-1.5 mr-0.5 hidden h-4 w-4 text-muted sm:block" aria-hidden="true" />
      {(['en', 'hi'] as const).map((lang) => (
        <button
          key={lang}
          type="button"
          lang={lang}
          onClick={() => choose(lang)}
          aria-pressed={language === lang}
          aria-label={t('shell.languageSwitch', { lang: lang === 'en' ? 'English' : 'हिन्दी' })}
          className={`min-h-[36px] min-w-[40px] rounded-pill px-2.5 transition-colors duration-fast ${
            language === lang ? 'bg-accent-soft text-accent' : 'text-muted hover:text-ink'
          }`}
        >
          {lang === 'en' ? 'EN' : 'हिन्दी'}
        </button>
      ))}
    </div>
  );
};
