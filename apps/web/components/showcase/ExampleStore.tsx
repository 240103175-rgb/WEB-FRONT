'use client';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { LangSwitch, useT } from '@/components/locale';
import { Storefront } from '@/components/storefront/Storefront';
import { buttonVariants } from '@/components/ui/button';
import { findShowcase } from '@/lib/showcase';

/** Example page: the real storefront in preview mode (no checkout, no analytics) plus a demo bar. */
export function ExampleStore({ handle }: { handle: string }) {
  const { t } = useT();
  const shop = findShowcase(handle);
  if (!shop) return null;
  return (
    <div className="flex min-h-dvh flex-col">
      <div className="sticky top-0 z-20 border-b border-border bg-surface/90 backdrop-blur">
        <div className="mx-auto flex min-h-14 max-w-6xl items-center gap-2 sm:gap-3 px-4 py-2">
          <Link href="/examples" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
            <ArrowLeft className="size-4" aria-hidden />
            <span className="sr-only sm:not-sr-only">{t('backToExamples')}</span>
          </Link>
          <span className="hidden flex-1 text-center text-sm text-muted sm:block">{t('demoBanner')}</span>
          <span className="flex-1 sm:hidden" />
          <LangSwitch />
          <Link href="/login" className={buttonVariants({ size: 'sm' })}>
            {t('createLikeThis')}
          </Link>
        </div>
      </div>
      <Storefront page={shop.page} cover={shop.cover} preview className="flex-1" />
    </div>
  );
}
