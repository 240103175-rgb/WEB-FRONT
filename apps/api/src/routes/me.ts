// Creator endpoints. Every query is scoped by the caller's page_id → no IDOR across sellers.
import { and, asc, desc, eq, gte, inArray, isNull, lt, lte, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import {
  availabilityRules,
  bookings,
  clickDaily,
  leads,
  links,
  orders,
  pages,
  products,
} from '../db/schema.js';
import { validateHandle } from '../domain/handle.js';
import { SELLER_ACTIONS } from '../domain/orderState.js';
import { idempotencyKey, parse, requireCreator } from '../lib/http.js';
import { uuidv7 } from '../lib/ids.js';
import { ProblemError, conflict, notFound } from '../lib/problem.js';
import { withIdempotency } from '../services/idempotency.js';
import { applyEvent, toOrderDto } from '../services/orders.js';
import { invalidatePage } from '../services/pages.js';
import { ownFilePrefix } from './uploads.js';

type OrderRow = typeof orders.$inferSelect;
const Uuid = z.string().uuid();
const Locale = z.enum(['kk', 'ru', 'en']);
const Url = z
  .string()
  .url()
  .refine((u) => /^https?:\/\//.test(u), 'http(s) URL required');
const HHMM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

const PageUpdate = z.object({
  handle: z.string().optional(),
  title: z.string().max(60).optional(),
  bio: z.string().max(300).optional(),
  avatar_url: Url.nullable().optional(),
  default_locale: Locale.optional(),
  theme: z
    .object({
      preset: z.enum(['steppe', 'almaty_night', 'minimal', 'bazaar']).optional(),
      accent_color: z
        .string()
        .regex(/^#[0-9a-fA-F]{6}$/)
        .optional(),
    })
    .optional(),
  contacts: z
    .object({
      whatsapp_phone: z
        .string()
        .regex(/^\+7\d{10}$/)
        .nullable()
        .optional(),
      telegram_username: z.string().max(64).nullable().optional(),
      instagram_username: z.string().max(64).nullable().optional(),
    })
    .optional(),
  kaspi: z
    .object({
      enabled: z.boolean().optional(),
      pay_link: Url.nullable().optional(),
      qr_image_url: Url.nullable().optional(),
      recipient_name: z.string().max(80).nullable().optional(),
      gold_phone: z
        .string()
        .regex(/^\+7\d{10}$/)
        .nullable()
        .optional(),
    })
    .optional(),
  published: z.boolean().optional(),
});

const LinkInput = z.object({
  title: z.string().min(1).max(80),
  url: Url,
  icon: z.string().max(40).nullable().optional(),
  enabled: z.boolean().default(true),
});

const ProductInput = z
  .object({
    type: z.enum(['physical', 'digital', 'consultation']),
    title: z.string().min(1).max(120),
    description: z.string().max(2000).default(''),
    price: z.object({ amount_minor: z.number().int().min(0), currency: z.enum(['KZT', 'USD', 'RUB']) }),
    image_url: Url.nullable().optional(),
    payment_methods: z
      .array(z.enum(['stripe', 'kaspi']))
      .min(1)
      .default(['kaspi']),
    digital_file_key: z.string().max(300).nullable().optional(),
    duration_minutes: z.number().int().min(15).max(240).nullable().optional(),
    stock: z.number().int().min(0).nullable().optional(),
    active: z.boolean().default(true),
  })
  .refine((p) => p.type !== 'consultation' || p.duration_minutes, {
    message: 'duration_minutes is required for consultations',
    path: ['duration_minutes'],
  });

const Availability = z.object({
  timezone: z.string().default('Asia/Almaty'),
  weekly: z
    .array(z.object({ weekday: z.number().int().min(1).max(7), start: HHMM, end: HHMM }))
    .max(50)
    .refine((w) => w.every((r) => r.start < r.end), 'start must be before end'),
});

type PageRow = typeof pages.$inferSelect;

async function myPage(ctx: AppContext, req: FastifyRequest): Promise<PageRow> {
  const creatorId = await requireCreator(ctx, req);
  const [page] = await ctx.db.select().from(pages).where(eq(pages.creatorId, creatorId)).limit(1);
  if (!page) throw notFound('Page');
  return page;
}

function pageDto(ctx: AppContext, p: PageRow) {
  return {
    id: p.id,
    handle: p.handle,
    title: p.title,
    bio: p.bio,
    avatar_url: p.avatarUrl,
    default_locale: p.defaultLocale,
    theme: p.theme,
    contacts: p.contacts,
    kaspi: p.kaspi,
    published: p.published,
    updated_at: p.updatedAt.toISOString(),
    public_url: `${ctx.cfg.APP_URL}/@${p.handle}`,
  };
}

const linkDto = (l: typeof links.$inferSelect) => ({
  id: l.id,
  title: l.title,
  url: l.url,
  icon: l.icon,
  enabled: l.enabled,
  position: l.position,
});

const productDto = (p: typeof products.$inferSelect) => ({
  id: p.id,
  type: p.type,
  title: p.title,
  description: p.description,
  price: { amount_minor: p.priceMinor, currency: p.currency },
  image_url: p.imageUrl,
  payment_methods: p.paymentMethods,
  digital_file_key: p.digitalFileKey,
  duration_minutes: p.durationMinutes,
  stock: p.stock,
  active: p.active,
  position: p.position,
});

const productValues = (b: z.infer<typeof ProductInput>) => ({
  type: b.type,
  title: b.title,
  description: b.description,
  priceMinor: b.price.amount_minor,
  currency: b.price.currency,
  imageUrl: b.image_url ?? null,
  paymentMethods: b.payment_methods,
  digitalFileKey: b.type === 'digital' ? (b.digital_file_key ?? null) : null,
  durationMinutes: b.type === 'consultation' ? (b.duration_minutes ?? 60) : null,
  stock: b.type === 'physical' ? (b.stock ?? null) : null,
  active: b.active,
});

/** Opaque keyset cursor: "<created_at ISO>|<id>". */
/** Owner-only view: the full phone is decrypted here for one-tap WhatsApp. Never logged, never on public routes. */
function sellerOrderDto(ctx: AppContext, o: OrderRow, title?: string, slot?: Date | null) {
  return { ...toOrderDto(o, title, slot), buyer_phone: ctx.pii.decrypt(o.buyerPhoneEnc) };
}

/** IDOR guard: a product may only point at a private file this seller uploaded (or keep its current one). */
function assertOwnFile(creatorId: string, key: string | null | undefined) {
  if (key && !key.startsWith(ownFilePrefix(creatorId)))
    throw new ProblemError(403, 'Forbidden', 'digital_file_key must be one of your uploads');
}

const encodeCursor = (d: Date, id: string) => Buffer.from(`${d.toISOString()}|${id}`).toString('base64url');
function decodeCursor(c?: string): Date | null {
  if (!c) return null;
  const [iso] = Buffer.from(c, 'base64url').toString().split('|');
  const d = new Date(iso ?? '');
  if (Number.isNaN(d.getTime())) throw new ProblemError(422, 'Validation failed', 'Bad cursor');
  return d;
}

async function assertHandleAvailable(ctx: AppContext, handle: string) {
  const err = validateHandle(handle);
  if (err) throw new ProblemError(422, 'Validation failed', err, [{ path: 'handle', message: err }]);
  const [taken] = await ctx.db
    .select({ id: pages.id })
    .from(pages)
    .where(sql`lower(${pages.handle}) = ${handle}`)
    .limit(1);
  if (taken) throw conflict('Handle taken');
}

/** PATCH semantics: absent fields keep their value; nested JSON objects are shallow-merged. */
function mergePage(page: PageRow, b: z.infer<typeof PageUpdate>) {
  return {
    handle: b.handle ?? page.handle,
    title: b.title ?? page.title,
    bio: b.bio ?? page.bio,
    avatarUrl: b.avatar_url === undefined ? page.avatarUrl : b.avatar_url,
    defaultLocale: b.default_locale ?? page.defaultLocale,
    theme: { ...page.theme, ...b.theme },
    contacts: { ...page.contacts, ...b.contacts },
    kaspi: { ...page.kaspi, ...b.kaspi },
    published: b.published ?? page.published,
  };
}

export async function meRoutes(app: FastifyInstance, ctx: AppContext) {
  // ---------- page ----------
  app.get('/me/page', async (req) => pageDto(ctx, await myPage(ctx, req)));

  app.patch('/me/page', async (req) => {
    const page = await myPage(ctx, req);
    const b = parse(PageUpdate, req.body);
    const handleChanged = b.handle !== undefined && b.handle !== page.handle;
    if (handleChanged) await assertHandleAvailable(ctx, b.handle!);
    await ctx.db.update(pages).set(mergePage(page, b)).where(eq(pages.id, page.id));
    if (handleChanged) await ctx.cache.del(`page:handle:${page.handle}`, `pageid:${page.handle}`);
    await invalidatePage(ctx, page.id);
    const [fresh] = await ctx.db.select().from(pages).where(eq(pages.id, page.id));
    return pageDto(ctx, fresh!);
  });

  // ---------- links ----------
  app.get('/me/links', async (req) => {
    const page = await myPage(ctx, req);
    const rows = await ctx.db
      .select()
      .from(links)
      .where(eq(links.pageId, page.id))
      .orderBy(asc(links.position));
    return rows.map(linkDto);
  });

  app.post('/me/links', async (req, reply) => {
    const page = await myPage(ctx, req);
    const b = parse(LinkInput, req.body);
    const [{ max } = { max: -1 }] = await ctx.db
      .select({ max: sql<number>`coalesce(max(${links.position}), -1)` })
      .from(links)
      .where(eq(links.pageId, page.id));
    const [row] = await ctx.db
      .insert(links)
      .values({
        id: uuidv7(),
        pageId: page.id,
        title: b.title,
        url: b.url,
        icon: b.icon ?? null,
        enabled: b.enabled,
        position: Number(max) + 1,
      })
      .returning();
    await invalidatePage(ctx, page.id);
    return reply.status(201).send(linkDto(row!));
  });

  app.put('/me/links/order', async (req, reply) => {
    const page = await myPage(ctx, req);
    const { ids } = parse(z.object({ ids: z.array(Uuid).max(200) }), req.body);
    await ctx.db.transaction(async (tx) => {
      for (const [i, id] of ids.entries()) {
        await tx
          .update(links)
          .set({ position: i })
          .where(and(eq(links.id, id), eq(links.pageId, page.id)));
      }
    });
    await invalidatePage(ctx, page.id);
    return reply.status(204).send();
  });

  app.patch('/me/links/:linkId', async (req) => {
    const page = await myPage(ctx, req);
    const { linkId } = parse(z.object({ linkId: Uuid }), req.params);
    const b = parse(LinkInput, req.body);
    const [row] = await ctx.db
      .update(links)
      .set({ title: b.title, url: b.url, icon: b.icon ?? null, enabled: b.enabled })
      .where(and(eq(links.id, linkId), eq(links.pageId, page.id)))
      .returning();
    if (!row) throw notFound('Link');
    await invalidatePage(ctx, page.id);
    return linkDto(row);
  });

  app.delete('/me/links/:linkId', async (req, reply) => {
    const page = await myPage(ctx, req);
    const { linkId } = parse(z.object({ linkId: Uuid }), req.params);
    const del = await ctx.db
      .delete(links)
      .where(and(eq(links.id, linkId), eq(links.pageId, page.id)))
      .returning({ id: links.id });
    if (!del.length) throw notFound('Link');
    await invalidatePage(ctx, page.id);
    return reply.status(204).send();
  });

  // ---------- products ----------
  app.get('/me/products', async (req) => {
    const page = await myPage(ctx, req);
    const rows = await ctx.db
      .select()
      .from(products)
      .where(and(eq(products.pageId, page.id), isNull(products.archivedAt)))
      .orderBy(asc(products.position));
    return rows.map(productDto);
  });

  app.post('/me/products', async (req, reply) => {
    const page = await myPage(ctx, req);
    const b = parse(ProductInput, req.body);
    assertOwnFile(page.creatorId, b.digital_file_key);
    const [{ n } = { n: 0 }] = await ctx.db
      .select({ n: sql<number>`count(*)::int` })
      .from(products)
      .where(eq(products.pageId, page.id));
    const [row] = await ctx.db
      .insert(products)
      .values({ id: uuidv7(), pageId: page.id, position: Number(n), ...productValues(b) })
      .returning();
    await invalidatePage(ctx, page.id);
    return reply.status(201).send(productDto(row!));
  });

  app.put('/me/products/order', async (req, reply) => {
    const page = await myPage(ctx, req);
    const { ids } = parse(z.object({ ids: z.array(Uuid).max(200) }), req.body);
    await ctx.db.transaction(async (tx) => {
      for (const [i, id] of ids.entries()) {
        // pageId in the WHERE: ids of other sellers' products are silently ignored (IDOR)
        await tx
          .update(products)
          .set({ position: i })
          .where(and(eq(products.id, id), eq(products.pageId, page.id)));
      }
    });
    await invalidatePage(ctx, page.id);
    return reply.status(204).send();
  });

  app.patch('/me/products/:productId', async (req) => {
    const page = await myPage(ctx, req);
    const { productId } = parse(z.object({ productId: Uuid }), req.params);
    const b = parse(ProductInput, req.body);
    const [current] = await ctx.db
      .select({ key: products.digitalFileKey })
      .from(products)
      .where(and(eq(products.id, productId), eq(products.pageId, page.id)));
    if (b.digital_file_key !== current?.key) assertOwnFile(page.creatorId, b.digital_file_key);
    const [row] = await ctx.db
      .update(products)
      .set(productValues(b))
      .where(and(eq(products.id, productId), eq(products.pageId, page.id), isNull(products.archivedAt)))
      .returning();
    if (!row) throw notFound('Product');
    await invalidatePage(ctx, page.id);
    return productDto(row);
  });

  app.delete('/me/products/:productId', async (req, reply) => {
    const page = await myPage(ctx, req);
    const { productId } = parse(z.object({ productId: Uuid }), req.params);
    const res = await ctx.db
      .update(products)
      .set({ archivedAt: new Date(), active: false })
      .where(and(eq(products.id, productId), eq(products.pageId, page.id)))
      .returning({ id: products.id });
    if (!res.length) throw notFound('Product');
    await invalidatePage(ctx, page.id);
    return reply.status(204).send();
  });

  app.put('/me/products/:productId/availability', async (req) => {
    const page = await myPage(ctx, req);
    const { productId } = parse(z.object({ productId: Uuid }), req.params);
    const b = parse(Availability, req.body);
    try {
      new Intl.DateTimeFormat('en', { timeZone: b.timezone });
    } catch {
      throw new ProblemError(422, 'Validation failed', 'Unknown timezone');
    }
    const [p] = await ctx.db
      .select({ id: products.id })
      .from(products)
      .where(
        and(eq(products.id, productId), eq(products.pageId, page.id), eq(products.type, 'consultation')),
      );
    if (!p) throw notFound('Product');
    await ctx.db
      .insert(availabilityRules)
      .values({ productId, timezone: b.timezone, weekly: b.weekly })
      .onConflictDoUpdate({
        target: availabilityRules.productId,
        set: { timezone: b.timezone, weekly: b.weekly },
      });
    await ctx.cache.incr(`slotsgen:${productId}`, 86_400);
    return b;
  });

  // ---------- orders ----------
  app.get('/me/orders', async (req) => {
    const page = await myPage(ctx, req);
    const q = parse(
      z.object({
        status: z
          .enum(['pending', 'awaiting_confirmation', 'paid', 'fulfilled', 'cancelled', 'expired', 'failed'])
          .optional(),
        cursor: z.string().optional(),
        limit: z.coerce.number().int().min(1).max(100).default(20),
      }),
      req.query,
    );
    const before = decodeCursor(q.cursor);
    const rows = await ctx.db
      .select({ order: orders, title: products.title, slot: bookings.slotStart })
      .from(orders)
      .innerJoin(products, eq(products.id, orders.productId))
      .leftJoin(bookings, eq(bookings.orderId, orders.id))
      .where(
        and(
          eq(orders.pageId, page.id),
          q.status ? eq(orders.status, q.status) : undefined,
          before ? lt(orders.createdAt, before) : undefined,
        ),
      )
      .orderBy(desc(orders.createdAt))
      .limit(q.limit + 1);
    const items = rows.slice(0, q.limit).map((r) => sellerOrderDto(ctx, r.order, r.title, r.slot));
    const last = rows[q.limit - 1];
    return {
      items,
      next_cursor: rows.length > q.limit && last ? encodeCursor(last.order.createdAt, last.order.id) : null,
    };
  });

  app.post('/me/orders/:orderId/transition', async (req, reply) => {
    const page = await myPage(ctx, req);
    const { orderId } = parse(z.object({ orderId: Uuid }), req.params);
    const key = idempotencyKey(req);
    const { action } = parse(
      z.object({ action: z.enum(['confirm_payment', 'fulfill', 'cancel']) }),
      req.body,
    );
    const [own] = await ctx.db
      .select({ id: orders.id })
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.pageId, page.id)));
    if (!own) throw notFound('Order'); // other sellers' orders are indistinguishable from missing
    const res = await withIdempotency(ctx, `transition:${orderId}`, key, { action }, async () => {
      const r = await applyEvent(ctx, orderId, SELLER_ACTIONS[action]);
      if (!r.ok) throw conflict(`Cannot ${action} an order in status ${r.order.status}`);
      return { status: 200, body: sellerOrderDto(ctx, r.order) };
    });
    return reply.status(res.status).send(res.body);
  });

  // ---------- leads ----------
  app.get('/me/leads', async (req) => {
    const page = await myPage(ctx, req);
    const q = parse(
      z.object({ cursor: z.string().optional(), limit: z.coerce.number().int().min(1).max(100).default(20) }),
      req.query,
    );
    const before = decodeCursor(q.cursor);
    const rows = await ctx.db
      .select()
      .from(leads)
      .where(and(eq(leads.pageId, page.id), before ? lt(leads.createdAt, before) : undefined))
      .orderBy(desc(leads.createdAt))
      .limit(q.limit + 1);
    const items = rows.slice(0, q.limit).map((l) => ({
      id: l.id,
      email: l.emailEnc ? ctx.pii.decrypt(l.emailEnc) : null, // owner-only view, never logged
      phone: l.phoneEnc ? ctx.pii.decrypt(l.phoneEnc) : null,
      name: l.name,
      utm_source: l.utmSource,
      created_at: l.createdAt.toISOString(),
    }));
    const last = rows[q.limit - 1];
    return {
      items,
      next_cursor: rows.length > q.limit && last ? encodeCursor(last.createdAt, last.id) : null,
    };
  });

  // ---------- analytics ----------
  app.get('/me/analytics/summary', async (req) => {
    const page = await myPage(ctx, req);
    const q = parse(z.object({ from: z.string().date(), to: z.string().date() }), req.query);
    const clicks = await ctx.db
      .select({
        source: clickDaily.utmSource,
        kind: clickDaily.kind,
        target: clickDaily.targetId,
        n: sql<number>`sum(${clickDaily.count})::int`,
      })
      .from(clickDaily)
      .where(and(eq(clickDaily.pageId, page.id), gte(clickDaily.day, q.from), lte(clickDaily.day, q.to)))
      .groupBy(clickDaily.utmSource, clickDaily.kind, clickDaily.targetId);
    const ord = await ctx.db
      .select({
        source: sql<string>`coalesce(${orders.utmSource}, 'direct')`,
        n: sql<number>`count(*)::int`,
        revenue: sql<number>`coalesce(sum(${orders.totalMinor}) filter (where ${inArray(orders.status, ['paid', 'fulfilled'])}), 0)::bigint`,
      })
      .from(orders)
      .where(
        and(
          eq(orders.pageId, page.id),
          gte(orders.createdAt, new Date(`${q.from}T00:00:00+05:00`)),
          lte(orders.createdAt, new Date(`${q.to}T23:59:59+05:00`)),
        ),
      )
      .groupBy(sql`1`);
    const bySource = new Map<string, { source: string; views: number; clicks: number; orders: number }>();
    const row = (s: string) =>
      bySource.get(s) ?? bySource.set(s, { source: s, views: 0, clicks: 0, orders: 0 }).get(s)!;
    const targets = new Map<string, number>();
    for (const c of clicks) {
      if (c.kind === 'view') row(c.source).views += c.n;
      else {
        row(c.source).clicks += c.n;
        if (c.target) targets.set(c.target, (targets.get(c.target) ?? 0) + c.n);
      }
    }
    for (const o of ord) row(o.source).orders += o.n;
    const top = [...targets.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
    const titles = top.length
      ? await ctx.db
          .select({ id: links.id, title: links.title })
          .from(links)
          .where(
            inArray(
              links.id,
              top.map(([id]) => id),
            ),
          )
          .union(
            ctx.db
              .select({ id: products.id, title: products.title })
              .from(products)
              .where(
                inArray(
                  products.id,
                  top.map(([id]) => id),
                ),
              ),
          )
      : [];
    const totals = [...bySource.values()];
    return {
      views: totals.reduce((s, r) => s + r.views, 0),
      clicks: totals.reduce((s, r) => s + r.clicks, 0),
      orders: totals.reduce((s, r) => s + r.orders, 0),
      revenue: { amount_minor: ord.reduce((s, o) => s + Number(o.revenue), 0), currency: 'KZT' as const },
      by_source: totals.sort((a, b) => b.views - a.views),
      top_targets: top.map(([id, n]) => ({
        target_id: id,
        title: titles.find((t) => t.id === id)?.title ?? '',
        clicks: n,
      })),
    };
  });

  // ---------- AI ----------
  app.post('/me/ai/page-draft', async (req, reply) => {
    await myPage(ctx, req);
    const b = parse(
      z.object({
        source_text: z.string().min(10).max(4000),
        languages: z.array(Locale).min(1).max(3).default(['kk', 'ru']),
      }),
      req.body,
    );
    if (ctx.integrations.ai.policy.isOpen())
      throw new ProblemError(503, 'AI unavailable', 'Fill the page manually');
    try {
      return await ctx.integrations.ai.draftPage(b.source_text, b.languages);
    } catch {
      return reply.status(503).type('application/problem+json').send({
        type: 'about:blank',
        title: 'AI unavailable',
        status: 503,
        detail: 'Fill the page manually',
      });
    }
  });
}
