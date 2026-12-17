// Checkout + order state transitions. Invariants (AGENTS.md):
//  #1 paid only from verified webhook (stripe) or seller confirm (kaspi)
//  #2 one provider event = one transition (payment_events unique)
//  #3 no double booking (partial unique index on bookings)
import { and, eq, inArray, lte, sql } from 'drizzle-orm';
import type { AppContext } from '../context.js';
import type { Db } from '../db/client.js';
import { availabilityRules, bookings, orders, pages, products, type OrderStatusDb } from '../db/schema.js';
import { ORDER_TTL_MS, nextStatus, type OrderEvent } from '../domain/orderState.js';
import { isValidSlot } from '../domain/slots.js';
import { multiply } from '../domain/money.js';
import { maskPhone, randomToken, sha256 } from '../lib/crypto.js';
import { orderReference, uuidv7 } from '../lib/ids.js';
import { recordCheckout, recordOrderTransition } from '../lib/metrics.js';
import { ProblemError, conflict, notFound } from '../lib/problem.js';
import { invalidatePage } from './pages.js';

export interface CheckoutInput {
  product_id: string;
  quantity: number;
  payment_method: 'stripe' | 'kaspi';
  slot_start?: string | null;
  buyer: {
    name: string;
    phone: string;
    email?: string | null;
    address?: string | null;
    comment?: string | null;
  };
  utm_source?: string | null;
}

type OrderRow = typeof orders.$inferSelect;

const isUniqueViolation = (e: unknown): boolean => {
  const err = e as { code?: string; cause?: { code?: string } };
  return err?.code === '23505' || err?.cause?.code === '23505';
};

async function loadSellable(ctx: AppContext, productId: string) {
  const [row] = await ctx.db
    .select({ product: products, page: pages })
    .from(products)
    .innerJoin(pages, eq(pages.id, products.pageId))
    .where(and(eq(products.id, productId), eq(products.active, true), eq(pages.published, true)))
    .limit(1);
  if (!row || row.product.archivedAt) throw notFound('Product');
  return row;
}

async function validateSlot(
  ctx: AppContext,
  product: typeof products.$inferSelect,
  slotStart?: string | null,
) {
  if (product.type !== 'consultation') return null;
  if (!slotStart)
    throw new ProblemError(422, 'Validation failed', 'slot_start is required for consultations');
  const [rule] = await ctx.db
    .select()
    .from(availabilityRules)
    .where(eq(availabilityRules.productId, product.id));
  const start = new Date(slotStart);
  const duration = product.durationMinutes ?? 60;
  const ok =
    rule &&
    isValidSlot(
      { weekly: rule.weekly, timeZone: rule.timezone, durationMinutes: duration, now: new Date() },
      start,
    );
  if (!ok) throw conflict('Slot is not available');
  return { start, end: new Date(start.getTime() + duration * 60_000) };
}

export async function checkout(ctx: AppContext, input: CheckoutInput, idempotencyKey: string) {
  const { product, page } = await loadSellable(ctx, input.product_id);
  if (!product.paymentMethods.includes(input.payment_method)) {
    throw new ProblemError(422, 'Validation failed', 'Payment method not accepted for this product');
  }
  if (input.payment_method === 'kaspi' && !page.kaspi.enabled) {
    throw new ProblemError(422, 'Validation failed', 'Seller has not enabled Kaspi');
  }
  if (input.payment_method === 'stripe' && ctx.integrations.stripe.policy.isOpen()) {
    throw conflict('Card payments are temporarily unavailable, please pay with Kaspi', {
      fallback: ['kaspi'],
    });
  }
  const slot = await validateSlot(ctx, product, input.slot_start);
  const quantity = product.type === 'consultation' ? 1 : input.quantity;
  const orderId = uuidv7();
  const accessToken = randomToken();
  const now = Date.now();
  const extra = [input.buyer.address, input.buyer.comment].filter(Boolean).join('\n');

  try {
    await ctx.db.transaction(async (tx) => {
      if (product.stock !== null) {
        const dec = await tx
          .update(products)
          .set({ stock: sql`${products.stock} - ${quantity}` })
          .where(and(eq(products.id, product.id), sql`${products.stock} >= ${quantity}`))
          .returning({ id: products.id });
        if (!dec.length) throw conflict('Out of stock');
      }
      await tx.insert(orders).values({
        id: orderId,
        pageId: page.id,
        productId: product.id,
        quantity,
        totalMinor: multiply(product.priceMinor, quantity),
        currency: product.currency,
        paymentMethod: input.payment_method,
        status: 'pending',
        reference: orderReference(),
        buyerName: input.buyer.name,
        buyerPhoneEnc: ctx.pii.encrypt(input.buyer.phone),
        buyerEmailEnc: input.buyer.email ? ctx.pii.encrypt(input.buyer.email) : null,
        buyerPhoneLast4: input.buyer.phone.slice(-4),
        buyerExtraEnc: extra ? ctx.pii.encrypt(extra) : null,
        accessTokenHash: sha256(accessToken),
        idempotencyKey,
        utmSource: input.utm_source ?? null,
        expiresAt: new Date(now + ORDER_TTL_MS[input.payment_method]),
      });
      if (slot) {
        await tx
          .insert(bookings)
          .values({ id: uuidv7(), orderId, productId: product.id, slotStart: slot.start, slotEnd: slot.end });
      }
    });
  } catch (e) {
    if (isUniqueViolation(e)) {
      recordCheckout(input.payment_method, 'conflict');
      throw conflict(slot ? 'Slot already taken' : 'Duplicate order');
    }
    throw e;
  }
  if (product.stock !== null) await invalidatePage(ctx, page.id); // in_stock may have flipped
  if (slot) await ctx.cache.incr(`slotsgen:${product.id}`, 86_400); // new slot list generation

  const [order] = await ctx.db.select().from(orders).where(eq(orders.id, orderId));
  const base = { order_id: orderId, status: 'pending' as OrderStatusDb, access_token: accessToken };

  if (input.payment_method === 'kaspi') {
    await ctx.queue.enqueue('notify_seller_order', { orderId }, { jobId: `new:${orderId}` });
    recordCheckout('kaspi', 'created');
    return {
      ...base,
      next_action: {
        type: 'kaspi_transfer' as const,
        kaspi: page.kaspi,
        amount: { amount_minor: order!.totalMinor, currency: order!.currency },
        reference: order!.reference,
      },
    };
  }

  try {
    const session = await ctx.integrations.stripe.createCheckoutSession({
      orderId,
      title: product.title,
      unitAmountMinor: product.priceMinor,
      currency: product.currency,
      quantity,
      successUrl: `${ctx.cfg.APP_URL}/o/${orderId}?t=${accessToken}`,
      cancelUrl: `${ctx.cfg.APP_URL}/@${page.handle}`,
      idempotencyKey: `checkout:${orderId}`,
    });
    await ctx.db.update(orders).set({ stripeSessionId: session.id }).where(eq(orders.id, orderId));
    recordCheckout('stripe', 'created');
    return { ...base, next_action: { type: 'redirect' as const, url: session.url } };
  } catch {
    // AC-3.6 graceful degradation: no 5xx to the buyer; release holds and point to Kaspi.
    recordCheckout('stripe', 'degraded');
    await applyEvent(ctx, orderId, { type: 'stripe_failed' });
    throw conflict('Card payments are temporarily unavailable, please pay with Kaspi', {
      fallback: ['kaspi'],
    });
  }
}

/** Side effects of entering a status (inside the same transaction as the status change). */
async function onEnter(tx: Db, order: OrderRow, to: OrderStatusDb) {
  const now = new Date();
  if (to === 'paid') {
    await tx.update(orders).set({ paidAt: now }).where(eq(orders.id, order.id));
    await tx.update(bookings).set({ status: 'confirmed' }).where(eq(bookings.orderId, order.id));
  }
  if (to === 'fulfilled') await tx.update(orders).set({ fulfilledAt: now }).where(eq(orders.id, order.id));
  if (to === 'cancelled' || to === 'expired' || to === 'failed') {
    await tx.update(bookings).set({ status: 'cancelled' }).where(eq(bookings.orderId, order.id));
    await tx
      .update(products)
      .set({ stock: sql`${products.stock} + ${order.quantity}` })
      .where(and(eq(products.id, order.productId), sql`${products.stock} IS NOT NULL`));
  }
}

export type TransitionResult =
  { ok: true; order: OrderRow; from: OrderStatusDb } | { ok: false; order: OrderRow; reason: 'illegal' };

/** The single entry point for every status change. Compare-and-set on status → safe under concurrency. */
export async function applyEvent(
  ctx: AppContext,
  orderId: string,
  event: OrderEvent,
  db: Db = ctx.db,
): Promise<TransitionResult> {
  const [order] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!order) throw notFound('Order');
  const to = nextStatus(order.status, event, order.paymentMethod);
  if (!to) return { ok: false, order, reason: 'illegal' };
  const result = await db.transaction(async (tx) => {
    const updated = await tx
      .update(orders)
      .set({ status: to })
      .where(and(eq(orders.id, orderId), eq(orders.status, order.status)))
      .returning();
    if (!updated.length) return null; // someone else moved it first
    await onEnter(tx as unknown as Db, order, to);
    return updated[0]!;
  });
  if (!result) {
    const [fresh] = await db.select().from(orders).where(eq(orders.id, orderId));
    return { ok: false, order: fresh!, reason: 'illegal' };
  }
  recordOrderTransition(order.status, to, order.paymentMethod);
  await afterTransition(ctx, result, order.status, to);
  return { ok: true, order: { ...result, status: to }, from: order.status };
}

async function afterTransition(ctx: AppContext, order: OrderRow, _from: OrderStatusDb, to: OrderStatusDb) {
  if (to === 'awaiting_confirmation' || to === 'paid') {
    await ctx.queue.enqueue('notify_seller_order', { orderId: order.id }, { jobId: `${to}:${order.id}` });
  }
  if (to === 'paid') {
    await ctx.queue.enqueue('send_receipt', { orderId: order.id }, { jobId: `receipt:${order.id}` });
    const [p] = await ctx.db
      .select({ type: products.type })
      .from(products)
      .where(eq(products.id, order.productId));
    if (p?.type === 'digital') await applyEvent(ctx, order.id, { type: 'seller_fulfill' }); // auto-fulfil digital
  }
}

export async function expireDueOrders(ctx: AppContext, now = new Date()): Promise<number> {
  const due = await ctx.db
    .select({ id: orders.id })
    .from(orders)
    .where(and(inArray(orders.status, ['pending', 'awaiting_confirmation']), lte(orders.expiresAt, now)))
    .limit(500);
  let n = 0;
  for (const { id } of due) if ((await applyEvent(ctx, id, { type: 'expire' })).ok) n++;
  return n;
}

/** Signed, short-lived download URL; invariant #5: only for paid/fulfilled digital orders. */
/** I5: short-lived signed URL; callers issue it only for paid/fulfilled orders. */
export function signedDownloadUrl(ctx: AppContext, fileKey: string, ttlSec = 900): string {
  return ctx.integrations.storage.signedGetUrl(fileKey, ttlSec);
}

export function toOrderDto(o: OrderRow, productTitle?: string, slotStart?: Date | null) {
  return {
    id: o.id,
    product_id: o.productId,
    product_title: productTitle,
    quantity: o.quantity,
    total: { amount_minor: o.totalMinor, currency: o.currency },
    payment_method: o.paymentMethod,
    status: o.status,
    buyer_name: o.buyerName,
    buyer_phone_masked: maskPhone(o.buyerPhoneLast4),
    reference: o.reference,
    utm_source: o.utmSource,
    slot_start: slotStart ? slotStart.toISOString() : null,
    created_at: o.createdAt.toISOString(),
    paid_at: o.paidAt ? o.paidAt.toISOString() : null,
  };
}
