'use client';
import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import type { CSSProperties } from 'react';
import { useT } from '@/components/locale';
import { SiteFooter, SiteHeader } from '@/components/SiteHeader';
import { Storefront } from '@/components/storefront/Storefront';
import { buttonVariants } from '@/components/ui/button';
import { findShowcase, SHOWCASE } from '@/lib/showcase';
import { cn } from '@/lib/utils';
import { ShowcaseCard } from './Showcase';

/** Example page: site header + breadcrumb, the real storefront in preview mode, more examples, footer. */
export function ExampleStore({ handle }: { handle: string }) {
  const { t } = useT();
  const shop = findShowcase(handle);
  if (!shop) return null;
  const same = SHOWCASE.filter((s) => s.category === shop.category && s !== shop);
  const more = [...same, ...SHOWCASE.filter((s) => s.category !== shop.category)].slice(0, 4);
  return (
    // The storefront's sticky profile card sits below the 64px site header.
    <div className="flex min-h-dvh flex-col" style={{ '--sticky-offset': '4rem' } as CSSProperties}>
      <SiteHeader />
      <div className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <nav aria-label={t('breadcrumb')}>
            <ol className="flex flex-wrap items-center gap-1 text-sm text-muted">
              <li>
                <Link href="/" className="hover:text-fg hover:underline">
                  {t('navHome')}
                </Link>
              </li>
              <ChevronRight className="size-4" aria-hidden />
              <li>
                <Link href="/examples" className="hover:text-fg hover:underline">
                  {t('examplesNav')}
                </Link>
              </li>
              <ChevronRight className="size-4" aria-hidden />
              <li aria-current="page" className="font-medium text-fg">
                {shop.page.title}
              </li>
            </ol>
          </nav>
          <div className="flex items-center justify-between gap-3">
            <span className="min-w-0 text-xs text-muted">{t('demoBanner')}</span>
            <Link href="/login" className={cn(buttonVariants({ size: 'sm' }), 'shrink-0 whitespace-nowrap')}>
              {t('createLikeThis')}
            </Link>
          </div>
        </div>
      </div>

      <Storefront page={shop.page} cover={shop.cover} preview />

      <section aria-labelledby="more" className="border-t border-border bg-bg">
        <div className="mx-auto max-w-6xl px-4 py-14">
          <div className="mb-6 flex items-end justify-between gap-4">
            <h2 id="more" className="text-2xl font-bold tracking-tight">
              {t('moreExamples')}
            </h2>
            <Link href="/examples" className="text-sm font-semibold underline-offset-4 hover:underline">
              {t('showcaseAll')}
            </Link>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {more.map((s) => (
              <ShowcaseCard key={s.page.handle} shop={s} />
            ))}
          </div>
        </div>
      </section>
      <SiteFooter />
    </div>
  );
}
