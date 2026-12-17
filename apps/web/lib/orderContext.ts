import type { Locale } from './i18n';

/** What the order page needs that the public order endpoint does not return (kept client-side only). */
export type OrderContext = {
  kaspi?: {
    pay_link?: string | null;
    qr_image_url?: string | null;
    recipient_name?: string | null;
    gold_phone?: string | null;
  };
  amount?: { amount_minor: number; currency: string };
  reference?: string;
  product_title?: string;
  seller_whatsapp?: string | null;
  handle?: string;
  locale?: Locale;
};

const key = (id: string) => `order:${id}`;

export function saveOrderContext(id: string, ctx: OrderContext): void {
  sessionStorage.setItem(key(id), JSON.stringify(ctx));
}

export function loadOrderContext(id: string): OrderContext | null {
  try {
    const raw = sessionStorage.getItem(key(id));
    return raw ? (JSON.parse(raw) as OrderContext) : null;
  } catch {
    return null;
  }
}
