// Public creator page — the hot path (ADR-0002). Static HTML via ISR (revalidate 60 s + on-demand tag),
// cached at the edge; interactive islands (checkout, lead form, beacons) hydrate on the client.
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Beacon } from '@/components/Beacon';
import { LeadForm } from '@/components/LeadForm';
import { ProductCard } from '@/components/ProductCard';
import type { PublicPage } from '@silteme/api-client';
import { fetchPublicPage } from '@/lib/api';
import { pickLocale, t } from '@/lib/i18n';

export const revalidate = 60;

type Props = { params: Promise<{ handle: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { handle } = await params;
  const page = await fetchPublicPage(handle.toLowerCase());
  if (!page) return { title: 'Silteme' };
  return {
    title: `${page.title} · Silteme`,
    description: page.bio,
    openGraph: {
      title: page.title,
      description: page.bio ?? '',
      images: page.avatar_url ? [page.avatar_url] : [],
    },
    alternates: { canonical: `/@${page.handle}` },
  };
}

export default async function PublicPageView({ params }: Props) {
  const { handle } = await params;
  const page = await fetchPublicPage(handle.toLowerCase());
  if (!page) notFound();
  const locale = pickLocale(page.default_locale);
  return (
    <main
      className="wrap"
      data-theme={page.theme?.preset ?? 'steppe'}
      style={page.theme?.accent_color ? { ['--accent' as string]: page.theme.accent_color } : undefined}
    >
      <Beacon handle={page.handle} />
      <header className="center">
        {page.avatar_url ? (
          <img className="avatar" src={page.avatar_url} alt="" width={88} height={88} />
        ) : (
          <div className="avatar" style={{ margin: '0 auto' }} />
        )}
        <h1>{page.title}</h1>
        {page.bio && <p className="muted">{page.bio}</p>}
      </header>
      <section className="stack" aria-label="links">
        {page.links.map((l) => (
          <a
            key={l.id}
            className="btn"
            href={l.url}
            rel="noopener nofollow"
            target="_blank"
            data-track="link_click"
            data-target={l.id}
          >
            {l.title}
          </a>
        ))}
      </section>
      {page.products.length > 0 && (
        <section className="stack" style={{ marginTop: 20 }} aria-label="products">
          {page.products.map((p) => (
            <ProductCard key={p.id} product={p} locale={locale} handle={page.handle} />
          ))}
        </section>
      )}
      {page.lead_magnet?.title && (
        <LeadForm
          handle={page.handle}
          title={page.lead_magnet.title}
          collect={page.lead_magnet.collect}
          locale={locale}
        />
      )}
      <Contacts c={page.contacts ?? {}} />
      {page.show_badge && (
        <p className="center">
          {/* Growth loop: every page advertises Silteme with referral attribution. */}
          <a
            className="badge"
            href={`/?ref=${page.handle}&utm_source=badge&utm_medium=page&utm_campaign=${page.handle}`}
          >
            {t(locale, 'madeWith')}
          </a>
        </p>
      )}
    </main>
  );
}

type ContactsT = NonNullable<PublicPage['contacts']>;

function Contacts({ c }: { c: ContactsT }) {
  return (
    <section className="row" style={{ justifyContent: 'center', marginTop: 20 }}>
      {c.whatsapp_phone && (
        <a
          className="btn small"
          href={`https://wa.me/${c.whatsapp_phone.replace('+', '')}`}
          data-track="contact_click"
        >
          WhatsApp
        </a>
      )}
      {c.telegram_username && (
        <a className="btn small" href={`https://t.me/${c.telegram_username}`} data-track="contact_click">
          Telegram
        </a>
      )}
      {c.instagram_username && (
        <a
          className="btn small"
          href={`https://instagram.com/${c.instagram_username}`}
          data-track="contact_click"
        >
          Instagram
        </a>
      )}
    </section>
  );
}
