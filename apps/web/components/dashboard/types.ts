import type { components } from '@silteme/api-client';

export type S = components['schemas'];
export type Page = S['Page'];
export type Product = S['Product'];
export type Link = S['Link'];
export type Order = S['Order'];
export type Stats = S['AnalyticsSummary'];
export type Api = ReturnType<typeof import('@/lib/api').browserApi>;

/** Product → the full ProductInput the PATCH endpoint expects. */
export function productInput(p: Product, patch: Partial<S['ProductInput']> = {}): S['ProductInput'] {
  return {
    type: p.type,
    title: p.title,
    description: p.description,
    price: p.price,
    image_url: p.image_url ?? null,
    payment_methods: p.payment_methods,
    digital_file_key: p.digital_file_key ?? null,
    duration_minutes: p.duration_minutes ?? null,
    stock: p.stock ?? null,
    active: p.active,
    ...patch,
  };
}

/** Buyer-facing preview of the seller's unsaved state (same shape the public endpoint returns). */
export function toPublicPage(page: Page, links: Link[], products: Product[]): S['PublicPage'] {
  return {
    handle: page.handle ?? '',
    title: page.title || (page.handle ?? ''),
    bio: page.bio,
    avatar_url: page.avatar_url,
    default_locale: page.default_locale,
    theme: page.theme,
    contacts: page.contacts,
    links: links
      .filter((l) => l.enabled !== false)
      .map(({ id, title, url, icon }) => ({ id, title, url, icon })),
    products: products
      .filter((p) => p.active !== false)
      .map((p) => ({
        id: p.id,
        type: p.type,
        title: p.title,
        description: p.description,
        price: p.price,
        image_url: p.image_url,
        payment_methods: p.payment_methods ?? ['kaspi'],
        in_stock: p.stock === null || p.stock === undefined || p.stock > 0,
      })),
    lead_magnet: null,
    show_badge: true,
  };
}
