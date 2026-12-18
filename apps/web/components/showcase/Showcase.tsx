'use client';
// Gallery of example Instagram storefronts: a teaser on the landing page and the full /examples page.
import { ArrowRight, MapPin } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';
import { useT } from '@/components/locale';
import { InstagramIcon } from '@/components/storefront/BrandIcons';
import { Badge } from '@/components/ui/card';
import { formatMoney, type MsgKey } from '@/lib/i18n';
import { SHOWCASE, SHOWCASE_CATEGORIES, type ShowcaseCategory, type ShowcaseShop } from '@/lib/showcase';
import { cn, contrastOn } from '@/lib/utils';

export function ShowcaseCard({ shop }: { shop: ShowcaseShop }) {
  const { t } = useT();
  const { page } = shop;
  const accent = page.theme?.accent_color ?? '#111827';
  const minPrice = Math.min(...page.products.map((p) => p.price.amount_minor));
  return (
    <Link
      href={`/examples/${page.handle}`}
      className="group flex flex-col overflow-hidden rounded-card border border-border bg-surface transition-[box-shadow,transform] hover:-translate-y-0.5 hover:shadow-lg"
    >
      <div className="relative h-36 overflow-hidden bg-subtle" aria-hidden>
        {shop.cover && (
          <Image
            src={shop.cover}
            alt=""
            fill
            sizes="(max-width: 640px) 100vw, 320px"
            unoptimized
            className="object-cover transition-transform duration-500 group-hover:scale-105"
          />
        )}
        <div
          className="absolute inset-0"
          style={{ background: `linear-gradient(to top, ${accent}cc, transparent 60%)` }}
        />
      </div>
      <div className="relative -mt-8 ml-5 size-16 overflow-hidden rounded-full border-4 border-surface bg-subtle shadow-sm">
        {page.avatar_url ? (
          <Image src={page.avatar_url} alt="" fill sizes="64px" unoptimized className="object-cover" />
        ) : (
          <span
            className="grid size-full place-items-center text-xl font-bold"
            style={{ background: accent, color: contrastOn(accent) }}
          >
            {page.title.slice(0, 1)}
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-3 p-5 pt-3">
        <div className="min-w-0">
          <h3 className="truncate font-semibold">{page.title}</h3>
          <p className="flex items-center gap-1 truncate text-sm text-muted">
            <InstagramIcon className="size-3.5 shrink-0" />@{page.handle}
          </p>
        </div>
        <p className="line-clamp-2 text-sm leading-relaxed text-muted">{page.bio}</p>
        <div className="grid grid-cols-3 gap-1.5" aria-hidden>
          {page.products.slice(0, 3).map((p) =>
            p.image_url ? (
              <div key={p.id} className="relative aspect-square overflow-hidden rounded-lg bg-subtle">
                <Image src={p.image_url} alt="" fill sizes="96px" unoptimized className="object-cover" />
              </div>
            ) : null,
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Badge>{t(`cat_${shop.category}` as MsgKey)}</Badge>
          <span className="inline-flex items-center gap-1 text-muted">
            <MapPin className="size-3.5" aria-hidden />
            {shop.city}
          </span>
          <span className="text-muted">
            · {shop.followers} {t('followers')}
          </span>
        </div>
        <div className="mt-auto flex items-center justify-between border-t border-border pt-3 text-sm">
          <span className="tabular font-semibold">
            {page.products.length} {t('productsCount')} ·{' '}
            {formatMoney({ amount_minor: minPrice, currency: 'KZT' })}+
          </span>
          <span className="inline-flex items-center gap-1 font-medium text-muted transition-colors group-hover:text-fg">
            {t('showcaseOpen')}
            <ArrowRight className="size-4" aria-hidden />
          </span>
        </div>
      </div>
    </Link>
  );
}

/** Landing teaser: first `limit` shops + a link to the full gallery. */
export function ShowcaseTeaser({ limit = 8 }: { limit?: number }) {
  const { t } = useT();
  return (
    <section aria-labelledby="showcase" className="mx-auto max-w-6xl px-4 pb-24">
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl space-y-2">
          <h2 id="showcase" className="text-3xl font-bold tracking-tight">
            {t('showcaseTitle')}
          </h2>
          <p className="text-lg leading-relaxed text-muted">{t('showcaseSub')}</p>
        </div>
        <Link
          href="/examples"
          className="inline-flex shrink-0 items-center gap-1.5 font-semibold underline-offset-4 hover:underline"
        >
          {t('showcaseAll')}
          <ArrowRight className="size-4" aria-hidden />
        </Link>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {SHOWCASE.slice(0, limit).map((s) => (
          <ShowcaseCard key={s.page.handle} shop={s} />
        ))}
      </div>
    </section>
  );
}

/** Full gallery with category filter. */
export function ShowcaseGallery() {
  const { t } = useT();
  const [cat, setCat] = useState<ShowcaseCategory | 'all'>('all');
  const shops = cat === 'all' ? SHOWCASE : SHOWCASE.filter((s) => s.category === cat);
  return (
    <>
      <div role="tablist" aria-label={t('examplesNav')} className="mb-8 flex flex-wrap gap-2">
        {(['all', ...SHOWCASE_CATEGORIES] as const).map((c) => (
          <button
            key={c}
            type="button"
            role="tab"
            aria-selected={cat === c}
            onClick={() => setCat(c)}
            className={cn(
              'min-h-10 rounded-full border px-4 text-sm font-medium transition-colors',
              cat === c ? 'border-fg bg-fg text-bg' : 'border-border bg-surface text-muted hover:text-fg',
            )}
          >
            {t(`cat_${c}` as MsgKey)}
          </button>
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {shops.map((s) => (
          <ShowcaseCard key={s.page.handle} shop={s} />
        ))}
      </div>
      <p className="mt-10 text-center text-sm text-muted">{t('showcaseNote')}</p>
    </>
  );
}
