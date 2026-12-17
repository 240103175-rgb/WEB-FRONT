import { and, eq, gte, lte, ne } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { availabilityRules, bookings, leads, orders, pages, products } from '../db/schema.js';
import { HANDLE_RE } from '../domain/handle.js';
import { computeSlots } from '../domain/slots.js';
import { safeEqual, sha256 } from '../lib/crypto.js';
import { idempotencyKey, parse, rateLimit } from '../lib/http.js';
import { uuidv7 } from '../lib/ids.js';
import { conflict, notFound } from '../lib/problem.js';
import { withIdempotency } from '../services/idempotency.js';
import { applyEvent, checkout, signedDownloadUrl } from '../services/orders.js';
import { getPublicPage } from '../services/pages.js';

const Handle = z.string().regex(HANDLE_RE);
const Phone = z.string().regex(/^\+7\d{10}$/);
const Uuid = z.string().uuid();
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const ClickEvent = z.object({
  kind: z.enum(['view', 'link_click', 'product_click', 'contact_click']),
  target_id: Uuid.nullable().optional(),
  session_id: z.string().min(1).max(64),
  utm: z
    .object({
      source: z.string().max(64).optional(),
      medium: z.string().max(64).optional(),
      campaign: z.string().max(64).optional(),
    })
    .optional(),
  referrer: z.string().max(512).nullable().optional(),
});

const LeadInput = z
  .object({
    email: z.string().email().nullable().optional(),
    phone: Phone.nullable().optional(),
    name: z.string().max(80).nullable().optional(),
    consent: z.literal(true),
    utm_source: z.string().max(64).nullable().optional(),
  })
  .refine((l) => l.email || l.phone, { message: 'email or phone is required', path: ['email'] });

const CheckoutBody = z.object({
  product_id: Uuid,
  quantity: z.number().int().min(1).max(50).default(1),
  payment_method: z.enum(['stripe', 'kaspi']),
  slot_start: z.string().datetime({ offset: true }).nullable().optional(),
  buyer: z.object({
    name: z.string().min(1).max(80),
    phone: Phone,
    email: z.string().email().nullable().optional(),
    address: z.string().max(300).nullable().optional(),
    comment: z.string().max(500).nullable().optional(),
  }),
  utm_source: z.string().max(64).nullable().optional(),
});

async function pageIdByHandle(ctx: AppContext, handle: string): Promise<string> {
  const cached = await getPublicPage(ctx, handle); // cache-first; avoids a DB hit per beacon
  if (!cached) throw notFound('Page');
  const key = `pageid:${handle}`;
  const hit = await ctx.cache.get(key);
  if (hit) return hit;
  const [p] = await ctx.db.select({ id: pages.id }).from(pages).where(eq(pages.handle, handle)).limit(1);
  if (!p) throw notFound('Page');
  await ctx.cache.set(key, p.id, 3600);
  return p.id;
}

async function loadOrderForBuyer(ctx: AppContext, orderId: string, token: string) {
  const [row] = await ctx.db
    .select({ order: orders, product: products })
    .from(orders)
    .innerJoin(products, eq(products.id, orders.productId))
    .where(eq(orders.id, orderId))
    .limit(1);
  // Same 404 for "no such order" and "wrong token" → no order enumeration (IDOR).
  if (!row || !safeEqual(row.order.accessTokenHash, sha256(token))) throw notFound('Order');
  return row;
}

async function buyerStatus(ctx: AppContext, orderId: string, token: string) {
  const { order, product } = await loadOrderForBuyer(ctx, orderId, token);
  const [booking] = await ctx.db.select().from(bookings).where(eq(bookings.orderId, orderId)).limit(1);
  const paid = order.status === 'paid' || order.status === 'fulfilled';
  return {
    order_id: order.id,
    status: order.status,
    download_url:
      paid && product.type === 'digital' && product.digitalFileKey
        ? signedDownloadUrl(ctx, product.digitalFileKey, order.id)
        : null,
    booking: booking ? { start: booking.slotStart.toISOString(), end: booking.slotEnd.toISOString() } : null,
  };
}

export async function publicRoutes(app: FastifyInstance, ctx: AppContext) {
  const perMin = ctx.cfg.RATE_LIMIT_PUBLIC_PER_MIN;

  app.get('/public/pages/:handle', async (req, reply) => {
    const { handle } = parse(z.object({ handle: Handle }), req.params);
    const page = await getPublicPage(ctx, handle);
    if (!page) throw notFound('Page');
    const etag = `W/"${page.handle}-${page.version}"`;
    reply.header('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=600');
    reply.header('ETag', etag);
    if (req.headers['if-none-match'] === etag) return reply.status(304).send();
    const { version, ...dto } = page;
    void version;
    return dto;
  });

  app.post('/public/pages/:handle/events', async (req, reply) => {
    await rateLimit(ctx, req, reply, 'events', perMin * 5);
    const { handle } = parse(z.object({ handle: Handle }), req.params);
    const evt = parse(ClickEvent, req.body);
    const pageId = await pageIdByHandle(ctx, handle);
    await ctx.cache.pushEvents('clicks', [
      JSON.stringify({
        page_id: pageId,
        kind: evt.kind,
        target_id: evt.target_id ?? null,
        session_id: evt.session_id,
        utm: evt.utm?.source ?? null,
        ts: Date.now(),
      }),
    ]);
    return reply.status(202).send();
  });

  app.post('/public/pages/:handle/leads', async (req, reply) => {
    await rateLimit(ctx, req, reply, 'leads', 10);
    const { handle } = parse(z.object({ handle: Handle }), req.params);
    const key = idempotencyKey(req);
    const body = parse(LeadInput, req.body);
    const pageId = await pageIdByHandle(ctx, handle);
    const res = await withIdempotency(ctx, `lead:${pageId}`, key, body, async () => {
      const contactHash = ctx.pii.hash(body.email ?? body.phone ?? '');
      const id = uuidv7();
      const inserted = await ctx.db
        .insert(leads)
        .values({
          id,
          pageId,
          emailEnc: body.email ? ctx.pii.encrypt(body.email) : null,
          phoneEnc: body.phone ? ctx.pii.encrypt(body.phone) : null,
          contactHash,
          name: body.name ?? null,
          consentAt: new Date(),
          utmSource: body.utm_source ?? null,
        })
        .onConflictDoNothing()
        .returning({ id: leads.id });
      if (inserted.length) {
        if (body.email)
          await ctx.queue.enqueue('send_lead_magnet', { leadId: id }, { jobId: `magnet:${id}` });
        return { status: 201, body: { id, magnet_sent: Boolean(body.email) } };
      }
      // AC-5.1: duplicate contact → 201 with the existing id.
      const [prev] = await ctx.db
        .select({ id: leads.id })
        .from(leads)
        .where(and(eq(leads.pageId, pageId), eq(leads.contactHash, contactHash)));
      return { status: 201, body: { id: prev!.id, magnet_sent: false } };
    });
    return reply.status(res.status).send(res.body);
  });

  app.get('/public/products/:productId/slots', async (req) => {
    const { productId } = parse(z.object({ productId: Uuid }), req.params);
    const q = parse(z.object({ from: Day, to: Day }), req.query);
    const gen = (await ctx.cache.get(`slotsgen:${productId}`)) ?? '0';
    const cacheKey = `slots:${productId}:${gen}:${q.from}:${q.to}`;
    const hit = await ctx.cache.get(cacheKey);
    if (hit) return JSON.parse(hit) as unknown;
    const [row] = await ctx.db
      .select({ product: products, rule: availabilityRules })
      .from(products)
      .leftJoin(availabilityRules, eq(availabilityRules.productId, products.id))
      .where(and(eq(products.id, productId), eq(products.type, 'consultation'), eq(products.active, true)));
    if (!row) throw notFound('Product');
    const taken = await ctx.db
      .select({ s: bookings.slotStart })
      .from(bookings)
      .where(
        and(
          eq(bookings.productId, productId),
          ne(bookings.status, 'cancelled'),
          gte(bookings.slotStart, new Date(`${q.from}T00:00:00Z`)),
          lte(bookings.slotStart, new Date(`${q.to}T23:59:59Z`)),
        ),
      );
    const slots = row.rule
      ? computeSlots({
          weekly: row.rule.weekly,
          timeZone: row.rule.timezone,
          durationMinutes: row.product.durationMinutes ?? 60,
          from: q.from,
          to: q.to,
          taken: new Set(taken.map((t) => t.s.getTime())),
          now: new Date(),
        })
      : [];
    const body = { slots: slots.map((s) => ({ start: s.start.toISOString(), end: s.end.toISOString() })) };
    await ctx.cache.set(cacheKey, JSON.stringify(body), 30); // AC-8.1: booked slot disappears ≤ 30 s
    return body;
  });

  app.post('/public/checkout', async (req, reply) => {
    await rateLimit(ctx, req, reply, 'checkout', ctx.cfg.RATE_LIMIT_CHECKOUT_PER_MIN);
    const key = idempotencyKey(req);
    const body = parse(CheckoutBody, req.body);
    const res = await withIdempotency(ctx, `checkout:${body.product_id}`, key, body, async () => ({
      status: 201,
      body: await checkout(ctx, body, key),
    }));
    return reply.status(res.status).send(res.body);
  });

  app.get('/public/orders/:orderId', async (req) => {
    const { orderId } = parse(z.object({ orderId: Uuid }), req.params);
    const { token } = parse(z.object({ token: z.string().min(10) }), req.query);
    return buyerStatus(ctx, orderId, token);
  });

  app.post('/public/orders/:orderId/mark-paid', async (req, reply) => {
    await rateLimit(ctx, req, reply, 'mark-paid', 10);
    const { orderId } = parse(z.object({ orderId: Uuid }), req.params);
    const { token } = parse(z.object({ token: z.string().min(10) }), req.query);
    await loadOrderForBuyer(ctx, orderId, token);
    // AC-3.4: the buyer can only move a Kaspi order to awaiting_confirmation, never to paid.
    const r = await applyEvent(ctx, orderId, { type: 'buyer_marked_paid' });
    if (!r.ok && r.order.status !== 'awaiting_confirmation') throw conflict(`Order is ${r.order.status}`);
    return buyerStatus(ctx, orderId, token);
  });
}
