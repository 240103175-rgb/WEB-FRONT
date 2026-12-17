'use client';
// UI language (kk/ru) for client trees. SSR renders the page's default; the buyer's choice is
// remembered in localStorage and applied after hydration, so ISR pages stay fully cacheable.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { pickLocale, t as translate, type Locale, type MsgKey } from '@/lib/i18n';

type Ctx = { locale: Locale; setLocale: (l: Locale) => void; t: (k: MsgKey) => string };
const LocaleCtx = createContext<Ctx | null>(null);
const KEY = 'silteme_lang';

export function LocaleProvider({ initial, children }: { initial: Locale; children: ReactNode }) {
  const [locale, setState] = useState<Locale>(initial);
  useEffect(() => {
    const q = new URLSearchParams(location.search).get('lang');
    const stored = q ?? localStorage.getItem(KEY);
    if (stored) setState(pickLocale(stored, initial));
  }, [initial]);
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  const setLocale = useCallback((l: Locale) => {
    localStorage.setItem(KEY, l);
    setState(l);
  }, []);
  const value = useMemo(
    () => ({ locale, setLocale, t: (k: MsgKey) => translate(locale, k) }),
    [locale, setLocale],
  );
  return <LocaleCtx.Provider value={value}>{children}</LocaleCtx.Provider>;
}

export function useT(): Ctx {
  const c = useContext(LocaleCtx);
  if (!c) throw new Error('useT outside LocaleProvider');
  return c;
}

/** KK | RU segmented switch (the two required languages). */
export function LangSwitch({ className }: { className?: string }) {
  const { locale, setLocale, t } = useT();
  return (
    <div
      role="radiogroup"
      aria-label={t('language')}
      className={cn(
        'inline-flex rounded-full border border-border bg-surface p-0.5 text-xs font-semibold',
        className,
      )}
    >
      {(['kk', 'ru'] as const).map((l) => (
        <button
          key={l}
          type="button"
          role="radio"
          aria-checked={locale === l}
          onClick={() => setLocale(l)}
          className={cn(
            'min-h-9 min-w-11 rounded-full px-3 uppercase transition-colors',
            locale === l ? 'bg-accent text-accent-fg' : 'text-muted hover:text-fg',
          )}
        >
          {l}
        </button>
      ))}
    </div>
  );
}
