'use client';
// Shared top bar: landing, examples gallery and example stores. Desktop shows inline links;
// phones get a compact bar (logo · language · menu) with a dropdown so nothing is cut off.
import { Menu, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { LangSwitch, useT } from '@/components/locale';
import { buttonVariants } from '@/components/ui/button';
import type { MsgKey } from '@/lib/i18n';
import { cn } from '@/lib/utils';

const NAV: { href: string; label: MsgKey; match: (p: string) => boolean }[] = [
  { href: '/', label: 'navHome', match: (p) => p === '/' },
  { href: '/examples', label: 'examplesNav', match: (p) => p.startsWith('/examples') },
  { href: '/#pricing', label: 'pricing', match: () => false },
];

export function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2.5" aria-label="Silteme">
      <span className="grid size-8 place-items-center rounded-lg bg-fg text-sm font-bold text-bg">S</span>
      <span className="font-semibold">Silteme</span>
    </Link>
  );
}

export function SiteHeader() {
  const { t } = useT();
  const pathname = usePathname() ?? '/';
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <header className="sticky top-0 z-30 border-b border-border/60 bg-bg/85 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-4">
        <div className="flex-1">
          <Logo />
        </div>
        <nav aria-label="main" className="hidden items-center gap-1 md:flex">
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              aria-current={n.match(pathname) ? 'page' : undefined}
              className={cn(
                buttonVariants({ variant: 'ghost', size: 'sm' }),
                n.match(pathname) ? 'text-fg' : 'text-muted',
              )}
            >
              {t(n.label)}
            </Link>
          ))}
        </nav>
        <LangSwitch className="ml-1" />
        <Link
          href="/login"
          className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'hidden md:inline-flex')}
        >
          {t('login')}
        </Link>
        <Link href="/login" className={cn(buttonVariants({ size: 'sm' }), 'hidden md:inline-flex')}>
          {t('startFree')}
        </Link>
        <button
          type="button"
          aria-label={t('menu')}
          aria-expanded={open}
          aria-controls="mobile-menu"
          onClick={() => setOpen((o) => !o)}
          className={cn(buttonVariants({ variant: 'ghost', size: 'icon' }), 'md:hidden')}
        >
          {open ? <X className="size-5" aria-hidden /> : <Menu className="size-5" aria-hidden />}
        </button>
      </div>
      {open && (
        <nav
          id="mobile-menu"
          aria-label="main"
          className="border-t border-border bg-bg px-4 pb-5 pt-2 shadow-lg md:hidden"
        >
          <ul className="flex flex-col">
            {NAV.map((n) => (
              <li key={n.href}>
                <Link
                  href={n.href}
                  onClick={() => setOpen(false)}
                  aria-current={n.match(pathname) ? 'page' : undefined}
                  className={cn(
                    'flex min-h-12 items-center rounded-xl px-3 text-base font-medium hover:bg-subtle',
                    n.match(pathname) ? 'bg-subtle text-fg' : 'text-fg',
                  )}
                >
                  {t(n.label)}
                </Link>
              </li>
            ))}
          </ul>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Link href="/login" className={buttonVariants({ variant: 'outline', size: 'md' })}>
              {t('login')}
            </Link>
            <Link href="/login" className={buttonVariants({ size: 'md' })}>
              {t('startFree')}
            </Link>
          </div>
        </nav>
      )}
    </header>
  );
}

export function SiteFooter() {
  const { t } = useT();
  return (
    <footer className="border-t border-border bg-surface">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 md:flex-row md:items-start md:justify-between">
        <div className="max-w-xs space-y-3">
          <Logo />
          <p className="text-sm leading-relaxed text-muted">{t('footerTagline')}</p>
        </div>
        <nav aria-label="footer" className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className="text-muted hover:text-fg">
              {t(n.label)}
            </Link>
          ))}
          <Link href="/login" className="text-muted hover:text-fg">
            {t('login')}
          </Link>
        </nav>
      </div>
      <p className="border-t border-border py-5 text-center text-xs text-muted">© 2026 Silteme · Алматы</p>
    </footer>
  );
}
