import { useCallback } from 'react';
import { t as sharedT } from '@/shared/i18n';
import { useAppStore } from '@/stores/useAppStore';
import { common } from './common';
import { shell } from './shell';
import { learner } from './learner';
import { account } from './account';
import { roles } from './roles';
import { marketing } from './marketing';

/**
 * Lightweight i18n (no library). Each namespace file maps a key to [English, हिन्दी], so a key can
 * never exist in one language only. `{name}` placeholders are filled from `vars`.
 */
export const dictionary = { ...common, ...shell, ...learner, ...account, ...roles, ...marketing } as const;
export type TKey = keyof typeof dictionary;
export type Lang = 'en' | 'hi';

export function translate(lang: Lang, key: TKey, vars?: Record<string, string | number>): string {
  const pair = dictionary[key] as readonly [string, string] | undefined;
  let text = pair ? pair[lang === 'hi' ? 1 : 0] : String(key);
  if (vars) for (const [k, v] of Object.entries(vars)) text = text.split(`{${k}}`).join(String(v));
  return text;
}

export function useT() {
  const language = useAppStore((s) => s.language) as Lang;
  const t = useCallback(
    (key: TKey, vars?: Record<string, string | number>) => translate(language, key, vars),
    [language],
  );
  // Existing keys from src/shared/i18n.ts (nav.*, hero.*, selector.*, footer.*, sticky.*) keep working.
  const ts = useCallback((key: string) => sharedT(language, key), [language]);
  return { t, ts, lang: language };
}
