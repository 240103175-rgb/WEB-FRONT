'use client';
import { useState } from 'react';
import type { PublicProduct } from '@silteme/api-client';
import { formatMoney, t, type Locale } from '@/lib/i18n';
import { CheckoutSheet } from './CheckoutSheet';

export function ProductCard({
  product,
  locale,
  handle,
}: {
  product: PublicProduct;
  locale: Locale;
  handle: string;
}) {
  const [open, setOpen] = useState(false);
  const cta = product.type === 'consultation' ? t(locale, 'book') : t(locale, 'buy');
  return (
    <article className="card product" data-testid="product">
      {product.image_url ? (
        <img src={product.image_url} alt="" width={72} height={72} loading="lazy" />
      ) : (
        <div className="ph" />
      )}
      <div className="stack" style={{ gap: 6 }}>
        <strong>{product.title}</strong>
        {product.description && <span className="muted">{product.description}</span>}
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span className="price">{formatMoney(product.price)}</span>
          <button
            className="btn primary small"
            disabled={product.in_stock === false}
            data-track="product_click"
            data-target={product.id}
            onClick={() => setOpen(true)}
          >
            {product.in_stock === false ? t(locale, 'outOfStock') : cta}
          </button>
        </div>
      </div>
      {open && (
        <CheckoutSheet product={product} locale={locale} handle={handle} onClose={() => setOpen(false)} />
      )}
    </article>
  );
}
