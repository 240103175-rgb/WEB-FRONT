'use client';
import type { PublicPage, PublicProduct } from '@silteme/api-client';
import { CalendarClock, FileDown, Package } from 'lucide-react';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import { useState } from 'react';
import { useT } from '@/components/locale';
import { Button } from '@/components/ui/button';
import { Badge, Card } from '@/components/ui/card';
import { formatMoney, type MsgKey } from '@/lib/i18n';
import { safeHttpsUrl } from '@/lib/utils';

// Checkout (sheet, forms, validation) loads only when a buyer taps Buy: keeps the hot public page light.
const Checkout = dynamic(() => import('./Checkout').then((m) => m.Checkout), { ssr: false });

const TYPE_ICON = { physical: Package, digital: FileDown, consultation: CalendarClock } as const;

export function ProductCard({
  product,
  page,
  preview,
}: {
  product: PublicProduct;
  page: PublicPage;
  preview: boolean;
}) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const image = safeHttpsUrl(product.image_url);
  const soldOut = product.in_stock === false;
  const Icon = TYPE_ICON[product.type];
  const cta = product.type === 'consultation' ? t('book') : t('buy');

  return (
    <Card data-testid="product" className="flex flex-col overflow-hidden">
      {image && (
        <div className="relative aspect-[4/3] w-full bg-subtle">
          <Image
            src={image}
            alt={product.title}
            fill
            sizes="(max-width: 480px) 100vw, 420px"
            unoptimized
            className="object-cover"
          />
        </div>
      )}
      <div className="flex flex-1 flex-col justify-between gap-3 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1.5">
            <Badge>{t(`type_${product.type}` as MsgKey)}</Badge>
            <h2 className="text-[17px] font-semibold leading-snug">{product.title}</h2>
            {product.description && (
              <p className="line-clamp-2 text-sm leading-relaxed text-muted">{product.description}</p>
            )}
          </div>
          {!image && (
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-subtle">
              <Icon className="size-5 text-muted" aria-hidden />
            </span>
          )}
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="tabular whitespace-nowrap text-lg font-bold">{formatMoney(product.price)}</span>
          <Button
            size="md"
            className="shrink-0 whitespace-nowrap"
            disabled={soldOut}
            data-track="product_click"
            data-target={product.id}
            onClick={() => !preview && setOpen(true)}
          >
            {soldOut ? t('outOfStock') : cta}
          </Button>
        </div>
      </div>
      {open && <Checkout product={product} page={page} open={open} onOpenChange={setOpen} />}
    </Card>
  );
}
