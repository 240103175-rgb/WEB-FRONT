// Hot path (ADR-0002): Redis page:{handle}:v{version} → Postgres only on miss. Writes bump version + invalidate.
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import type { AppContext } from '../context.js';
import { links, pages, products } from '../db/schema.js';
import { recordCacheOutcome, recordExternalCall, withSpan } from '../lib/metrics.js';

type PageRow = typeof pages.$inferSelect;

const TTL = 600;
const vKey = (h: string) => `page:handle:${h}`;
const pKey = (h: string, v: number | string) => `page:${h}:v${v}`;

export interface PublicPageDto {
  handle: string;
  title: string;
  bio: string;
  avatar_url: string | null;
  default_locale: 'kk' | 'ru' | 'en';
  theme: PageRow['theme'];
  contacts: PageRow['contacts'];
  links: { id: string; title: string; url: string; icon: string | null }[];
  products: {
    id: string;
    type: 'physical' | 'digital' | 'consultation';
    title: string;
    description: string;
    price: { amount_minor: number; currency: 'KZT' | 'USD' | 'RUB' };
    image_url: string | null;
    payment_methods: ('stripe' | 'kaspi')[];
    in_stock: boolean;
  }[];
  lead_magnet: { title: string; collect: 'email' | 'phone' | 'both' } | null;
  show_badge: boolean;
  version: number;
}

async function loadFromDb(ctx: AppContext, handle: string): Promise<PublicPageDto | null> {
  const [page] = await ctx.db
    .select()
    .from(pages)
    .where(and(sql`lower(${pages.handle}) = ${handle}`, eq(pages.published, true)))
    .limit(1);
  if (!page) return null;
  const [ls, ps] = await Promise.all([
    ctx.db
      .select()
      .from(links)
      .where(and(eq(links.pageId, page.id), eq(links.enabled, true)))
      .orderBy(asc(links.position)),
    ctx.db
      .select()
      .from(products)
      .where(and(eq(products.pageId, page.id), eq(products.active, true), isNull(products.archivedAt)))
      .orderBy(asc(products.position)),
  ]);
  const stripeOpen = ctx.integrations.stripe.policy.isOpen();
  return {
    handle: page.handle,
    title: page.title,
    bio: page.bio,
    avatar_url: page.avatarUrl,
    default_locale: page.defaultLocale,
    theme: page.theme,
    contacts: page.contacts,
    links: ls.map((l) => ({ id: l.id, title: l.title, url: l.url, icon: l.icon })),
    products: ps.map((p) => ({
      id: p.id,
      type: p.type,
      title: p.title,
      description: p.description,
      price: { amount_minor: p.priceMinor, currency: p.currency },
      image_url: p.imageUrl,
      // AC-3.6: when Stripe's breaker is open, the card option disappears and Kaspi still works.
      payment_methods: p.paymentMethods.filter((m) => !(m === 'stripe' && stripeOpen)),
      in_stock: p.stock === null || p.stock > 0,
    })),
    lead_magnet: page.leadMagnet ? { title: page.leadMagnet.title, collect: page.leadMagnet.collect } : null,
    show_badge: true, // growth loop: "Made with Silteme" on every page (Pro can hide later)
    version: page.version,
  };
}

export async function getPublicPage(ctx: AppContext, rawHandle: string): Promise<PublicPageDto | null> {
  const handle = rawHandle.toLowerCase();
  return withSpan('cache.public_page', { attributes: { 'silteme.handle': handle } }, async () => {
    const version = await ctx.cache.get(vKey(handle));
    if (version) {
      const hit = await ctx.cache.get(pKey(handle, version));
      if (hit) {
        recordCacheOutcome('public_page', 'hit');
        return JSON.parse(hit) as PublicPageDto; // invariant #4: no Postgres on cache hit
      }
    }
    recordCacheOutcome('public_page', 'miss');
    const dto = await loadFromDb(ctx, handle);
    if (!dto) return null;
    await ctx.cache.set(pKey(handle, dto.version), JSON.stringify(dto), TTL);
    await ctx.cache.set(vKey(handle), String(dto.version), TTL);
    return dto;
  });
}

/** Call after any write that changes what the public sees. Bumps version, drops cache, revalidates ISR. */
export async function invalidatePage(ctx: AppContext, pageId: string): Promise<void> {
  const [row] = await ctx.db
    .update(pages)
    .set({ version: sql`${pages.version} + 1`, updatedAt: new Date() })
    .where(eq(pages.id, pageId))
    .returning({ handle: pages.handle, version: pages.version });
  if (!row) return;
  const h = row.handle.toLowerCase();
  await ctx.cache.del(vKey(h), pKey(h, row.version - 1));
  void revalidate(ctx, h);
}

/**
 * Fire-and-forget ISR revalidation (invariant 4). The write has already committed and the
 * Redis cache is dropped, so a failure only leaves the CDN copy stale until its s-maxage
 * expires. It must still be visible: one structured log line and an error metric (E-1).
 */
async function revalidate(ctx: AppContext, handle: string): Promise<void> {
  const started = performance.now();
  try {
    await ctx.revalidateWeb(handle);
    recordExternalCall('web-revalidate', 'ok', performance.now() - started, false);
  } catch (err) {
    recordExternalCall('web-revalidate', 'error', performance.now() - started, false);
    console.error(
      JSON.stringify({
        level: 'error',
        event: 'isr_revalidate_failed',
        handle,
        tag: `page:${handle}`,
        error: err instanceof Error ? err.message : String(err),
      }),
    );
  }
}
