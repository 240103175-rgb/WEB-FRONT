'use client';
import Link from 'next/link';
import { LangSwitch, useT } from '@/components/locale';
import { buttonVariants } from '@/components/ui/button';

/** Top bar shared by the landing page and the examples gallery. */
export function SiteHeader() {
  const { t } = useT();
  return (
    <header className="sticky top-0 z-20 border-b border-border/60 bg-bg/80 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4">
        <Link href="/" className="flex flex-1 items-center gap-3">
          <span className="grid size-8 place-items-center rounded-lg bg-fg text-sm font-bold text-bg">S</span>
          <span className="font-semibold">Silteme</span>
        </Link>
        <Link href="/examples" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
          {t('examplesNav')}
        </Link>
        <LangSwitch />
        <Link href="/login" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
          {t('login')}
        </Link>
      </div>
    </header>
  );
}
