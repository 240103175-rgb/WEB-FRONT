'use client';
// Landing + fake-door pricing (validation method #2): "Reserve Pro" is a real checkout on Silteme's own page,
// so intent is measured as orders, not email signups. UTM + ref are kept for the acquisition funnel.
import type { PublicPage } from '@silteme/api-client';
import { BarChart3, Check, CreditCard, Layers } from 'lucide-react';
import Link from 'next/link';
import { PhonePreview } from '@/components/dashboard/PhonePreview';
import { LangSwitch, useT } from '@/components/locale';
import { RefKeeper } from '@/components/RefKeeper';
import { buttonVariants } from '@/components/ui/button';
import { Badge, Card } from '@/components/ui/card';
import type { MsgKey } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/** Illustration only: a sample storefront rendered by the real component. */
const SAMPLE: PublicPage = {
  handle: 'aru.cakes',
  title: 'Aru Cakes',
  bio: 'Алматыдағы үй торттары · Домашние торты в Алматы',
  theme: { preset: 'steppe' },
  contacts: { instagram_username: 'aru.cakes', whatsapp_phone: '+77010000000' },
  links: [{ id: 'l1', title: 'Instagram', url: 'https://instagram.com/' }],
  products: [
    {
      id: 'p1',
      type: 'physical',
      title: 'Бенто-торт',
      description: '450 г · 2–3 адамға',
      price: { amount_minor: 1250000, currency: 'KZT' },
      payment_methods: ['kaspi'],
      in_stock: true,
    },
    {
      id: 'p2',
      type: 'digital',
      title: 'PDF: 10 крем рецепті',
      price: { amount_minor: 490000, currency: 'KZT' },
      payment_methods: ['kaspi'],
      in_stock: true,
    },
    {
      id: 'p3',
      type: 'consultation',
      title: 'Мастер-класс 1:1',
      price: { amount_minor: 1500000, currency: 'KZT' },
      payment_methods: ['kaspi'],
      in_stock: true,
    },
  ],
  show_badge: true,
};

const FEATURES: { icon: typeof CreditCard; title: MsgKey; text: MsgKey }[] = [
  { icon: CreditCard, title: 'feat1Title', text: 'feat1Text' },
  { icon: Layers, title: 'feat2Title', text: 'feat2Text' },
  { icon: BarChart3, title: 'feat3Title', text: 'feat3Text' },
];

const TIERS: { name: string; price: string; items: MsgKey[]; pro?: boolean }[] = [
  { name: 'Free', price: '0 ₸', items: ['plan_free_1', 'plan_free_2'] },
  { name: 'Pro', price: '2 490 ₸', items: ['plan_pro_1', 'plan_pro_2'], pro: true },
  { name: 'Business', price: '6 990 ₸', items: ['plan_biz_1', 'plan_biz_2'] },
];

export function Landing() {
  const { t } = useT();
  return (
    <div className="min-h-dvh bg-bg">
      <RefKeeper />
      <header className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4">
        <span className="grid size-8 place-items-center rounded-lg bg-fg text-sm font-bold text-bg">S</span>
        <span className="flex-1 font-semibold">Silteme</span>
        <LangSwitch />
        <Link href="/login" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
          {t('login')}
        </Link>
      </header>

      <section className="mx-auto grid max-w-6xl items-center gap-12 px-4 pb-16 pt-8 lg:grid-cols-[1fr_auto] lg:pt-16">
        <div className="flex flex-col items-start gap-6">
          <Badge>{t('heroBadge')}</Badge>
          <h1 className="text-4xl font-bold leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl">
            {t('heroTitle')}
          </h1>
          <p className="max-w-xl text-lg leading-relaxed text-muted">{t('heroSub')}</p>
          <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
            <Link href="/login" className={buttonVariants({ size: 'lg' })}>
              {t('startFree')}
            </Link>
            <a
              href="/@demo?utm_source=landing&utm_medium=cta"
              className={buttonVariants({ variant: 'outline', size: 'lg' })}
            >
              {t('seeDemo')}
            </a>
          </div>
        </div>
        <PhonePreview page={SAMPLE} className="hidden sm:block" />
      </section>

      <section className="mx-auto grid max-w-6xl gap-4 px-4 pb-20 md:grid-cols-3">
        {FEATURES.map((f) => (
          <Card key={f.title} className="flex flex-col gap-3 p-6">
            <span className="grid size-11 place-items-center rounded-xl bg-subtle">
              <f.icon className="size-5" aria-hidden />
            </span>
            <h2 className="text-lg font-semibold">{t(f.title)}</h2>
            <p className="leading-relaxed text-muted">{t(f.text)}</p>
          </Card>
        ))}
      </section>

      <section aria-labelledby="pricing" className="mx-auto max-w-6xl px-4 pb-24">
        <h2 id="pricing" className="mb-8 text-3xl font-bold tracking-tight">
          {t('pricing')}
        </h2>
        <div className="grid gap-4 md:grid-cols-3">
          {TIERS.map((tier) => (
            <Card
              key={tier.name}
              className={cn('flex flex-col gap-5 p-6', tier.pro && 'border-fg ring-1 ring-fg')}
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold">{tier.name}</span>
                {tier.pro && <Badge className="bg-fg text-bg">{t('popular')}</Badge>}
              </div>
              <p>
                <span className="tabular text-4xl font-bold tracking-tight">{tier.price}</span>
                {tier.price !== '0 ₸' && <span className="text-muted">{t('perMonth')}</span>}
              </p>
              <ul className="flex flex-1 flex-col gap-2.5">
                {tier.items.map((i) => (
                  <li key={i} className="flex items-start gap-2 text-[15px]">
                    <Check className="mt-0.5 size-4 shrink-0" aria-hidden />
                    {t(i)}
                  </li>
                ))}
              </ul>
              {tier.pro ? (
                <a
                  href="/@silteme?utm_source=landing&utm_medium=pricing&utm_campaign=reserve_pro"
                  data-fake-door="reserve_pro"
                  className={buttonVariants({ block: true })}
                >
                  {t('reservePro')}
                </a>
              ) : (
                <Link href="/login" className={buttonVariants({ variant: 'outline', block: true })}>
                  {t('startFree')}
                </Link>
              )}
            </Card>
          ))}
        </div>
      </section>
      <footer className="border-t border-border py-8 text-center text-sm text-muted">
        silteme.kz · Алматы
      </footer>
    </div>
  );
}
