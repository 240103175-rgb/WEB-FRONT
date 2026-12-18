// One example storefront, rendered by the real Storefront component with static showcase data.
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { LocaleProvider } from '@/components/locale';
import { ExampleStore } from '@/components/showcase/ExampleStore';
import { findShowcase, SHOWCASE } from '@/lib/showcase';

type Props = { params: Promise<{ handle: string }> };

export function generateStaticParams() {
  return SHOWCASE.map((s) => ({ handle: s.page.handle }));
}
export const dynamicParams = false;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const shop = findShowcase((await params).handle);
  return shop ? { title: `${shop.page.title} · Silteme`, description: shop.page.bio } : { title: 'Silteme' };
}

export default async function ExamplePage({ params }: Props) {
  const shop = findShowcase((await params).handle);
  if (!shop) notFound();
  return (
    <LocaleProvider initial="kk">
      <ExampleStore handle={shop.page.handle} />
    </LocaleProvider>
  );
}
