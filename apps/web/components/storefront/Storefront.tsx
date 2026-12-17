'use client';
// The public storefront. Also rendered inside the dashboard's live phone preview (preview=true:
// no checkout, no analytics, links inert) so sellers see exactly what buyers see.
import type { PublicPage } from '@silteme/api-client';
import { ShoppingBag } from 'lucide-react';
import Image from 'next/image';
import { LangSwitch, useT } from '@/components/locale';
import { EmptyState } from '@/components/ui/empty-state';
import { cn, safeHttpsUrl, themeOf, themeStyle } from '@/lib/utils';
import { waLink } from '@/lib/whatsapp';
import { InstagramIcon, TelegramIcon, WhatsAppIcon } from './BrandIcons';
import { LeadForm } from './LeadForm';
import { ProductCard } from './ProductCard';

type Props = { page: PublicPage; preview?: boolean; className?: string };

function Socials({ page, preview }: { page: PublicPage; preview: boolean }) {
  const c = page.contacts ?? {};
  const items = [
    c.instagram_username && {
      href: `https://instagram.com/${encodeURIComponent(c.instagram_username)}`,
      label: 'Instagram',
      Icon: InstagramIcon,
    },
    c.telegram_username && {
      href: `https://t.me/${encodeURIComponent(c.telegram_username)}`,
      label: 'Telegram',
      Icon: TelegramIcon,
    },
    c.whatsapp_phone && { href: waLink(c.whatsapp_phone), label: 'WhatsApp', Icon: WhatsAppIcon },
  ].filter(Boolean) as { href: string; label: string; Icon: typeof InstagramIcon }[];
  if (!items.length) return null;
  return (
    <nav aria-label="social" className="flex justify-center gap-2">
      {items.map(({ href, label, Icon }) => (
        <a
          key={label}
          href={preview ? undefined : href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={label}
          data-track="contact_click"
          className="grid size-12 place-items-center rounded-full border border-border bg-surface text-fg transition-colors hover:bg-subtle"
        >
          <Icon className="size-5" />
        </a>
      ))}
    </nav>
  );
}

function Header({ page, preview }: { page: PublicPage; preview: boolean }) {
  const avatar = safeHttpsUrl(page.avatar_url);
  const initials = page.title.trim().slice(0, 1).toUpperCase() || 'S';
  return (
    <header className="flex flex-col items-center gap-3 text-center">
      <div className="relative size-24 overflow-hidden rounded-full border border-border bg-subtle">
        {avatar ? (
          <Image src={avatar} alt="" fill sizes="96px" unoptimized className="object-cover" priority />
        ) : (
          <span className="grid size-full place-items-center text-3xl font-semibold text-muted">
            {initials}
          </span>
        )}
      </div>
      <div className="space-y-1.5">
        <h1 className="text-2xl font-bold tracking-tight">{page.title}</h1>
        {page.bio && (
          <p className="mx-auto max-w-[34ch] text-[15px] leading-relaxed text-muted">{page.bio}</p>
        )}
      </div>
      <Socials page={page} preview={preview} />
    </header>
  );
}

export function Storefront({ page, preview = false, className }: Props) {
  const { t } = useT();
  const links = page.links.map((l) => ({ ...l, url: safeHttpsUrl(l.url) })).filter((l) => l.url);
  return (
    <div
      data-theme={themeOf(page.theme?.preset)}
      style={themeStyle(page)}
      className={cn('bg-bg text-fg', preview ? 'min-h-full' : 'min-h-dvh', className)}
    >
      <main className="mx-auto flex w-full max-w-[480px] flex-col gap-6 px-4 pb-10 pt-4">
        {/* In the dashboard preview the seller's own switch controls the language. */}
        <div className="flex min-h-10 justify-end">{!preview && <LangSwitch />}</div>
        <Header page={page} preview={preview} />

        {links.length > 0 && (
          <section aria-label="links" className="flex flex-col gap-3">
            {links.map((l) => (
              <a
                key={l.id}
                href={preview ? undefined : (l.url ?? undefined)}
                target="_blank"
                rel="noopener nofollow noreferrer"
                data-track="link_click"
                data-target={l.id}
                className="flex min-h-14 items-center justify-center rounded-2xl border border-border bg-surface px-4 text-center text-[15px] font-semibold transition-colors hover:bg-subtle"
              >
                {l.title}
              </a>
            ))}
          </section>
        )}

        <section aria-label="products" className="flex flex-col gap-3">
          {page.products.length === 0 ? (
            <EmptyState icon={ShoppingBag} title={t('storeEmptyTitle')} text={t('storeEmptyText')} />
          ) : (
            page.products.map((p) => <ProductCard key={p.id} product={p} page={page} preview={preview} />)
          )}
        </section>

        {page.lead_magnet?.title && (
          <LeadForm
            handle={page.handle}
            title={page.lead_magnet.title}
            collect={page.lead_magnet.collect}
            preview={preview}
          />
        )}

        {page.show_badge && (
          <footer className="pt-2 text-center">
            <a
              href={preview ? undefined : `/?ref=${page.handle}&utm_source=badge`}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-muted hover:text-fg"
            >
              <span className="grid size-4 place-items-center rounded bg-fg text-[9px] font-bold text-bg">
                S
              </span>
              {t('madeWith')}
            </a>
          </footer>
        )}
      </main>
    </div>
  );
}
