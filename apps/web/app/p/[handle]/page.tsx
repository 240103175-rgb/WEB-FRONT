// Public creator page — the hot path (ADR-0002). Static HTML via ISR (revalidate 60 s + on-demand tag),
// cached at the edge; interactive islands (checkout, lead form, beacons) hydrate on the client.
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Beacon } from '@/components/Beacon';
import { LocaleProvider } from '@/components/locale';
import { Storefront } from '@/components/storefront/Storefront';
import { fetchPublicPage } from '@/lib/api';
import { pickLocale } from '@/lib/i18n';
import { safeHttpsUrl } from '@/lib/utils';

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
      images: safeHttpsUrl(page.avatar_url) ? [page.avatar_url as string] : [],
    },
    alternates: { canonical: `/@${page.handle}` },
  };
}

export default async function PublicPageView({ params }: Props) {
  const { handle } = await params;
  const page = await fetchPublicPage(handle.toLowerCase());
  if (!page) notFound();
  return (
    <LocaleProvider initial={pickLocale(page.default_locale)}>
      <Beacon handle={page.handle} />
      <Storefront page={page} />
    </LocaleProvider>
  );
}
