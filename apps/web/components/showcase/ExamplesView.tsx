'use client';
import { SiteFooter, SiteHeader } from '@/components/SiteHeader';
import { useT } from '@/components/locale';
import { ShowcaseGallery } from './Showcase';

export function ExamplesView() {
  const { t } = useT();
  return (
    <div className="min-h-dvh bg-bg">
      <SiteHeader />
      <main className="mx-auto max-w-6xl px-4 pb-24 pt-10 lg:pt-16">
        <div className="mb-8 max-w-2xl space-y-3">
          <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">{t('showcaseTitle')}</h1>
          <p className="text-lg leading-relaxed text-muted">{t('showcaseSub')}</p>
        </div>
        <ShowcaseGallery />
      </main>
      <SiteFooter />
    </div>
  );
}
