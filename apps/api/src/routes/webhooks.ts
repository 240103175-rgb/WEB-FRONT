// Webhooks: verify signature/secret BEFORE trusting the body; record provider event id; process once.
import { and, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../context.js';
import { creators, orders, pages, paymentEvents } from '../db/schema.js';
import { SELLER_ACTIONS } from '../domain/orderState.js';
import { verifyStripeSignature } from '../integrations/stripe.js';
import { safeEqual } from '../lib/crypto.js';
import { uuidv7 } from '../lib/ids.js';
import { recordWebhook } from '../lib/metrics.js';
import { ProblemError, unauthorized } from '../lib/problem.js';
import { applyEvent } from '../services/orders.js';

type StripeEvent = {
  id: string;
  type: string;
  data: { object: { id?: string; metadata?: { order_id?: string }; client_reference_id?: string } };
};

type TgUpdate = {
  message?: { chat: { id: number }; from?: { id: number }; text?: string };
  callback_query?: { id: string; from: { id: number }; data?: string };
};

const STRIPE_EVENTS: Record<string, 'stripe_paid' | 'stripe_failed' | 'expire'> = {
  'checkout.session.completed': 'stripe_paid',
  'checkout.session.async_payment_succeeded': 'stripe_paid',
  'checkout.session.async_payment_failed': 'stripe_failed',
  'checkout.session.expired': 'expire',
};

/** Order id from session metadata, only if that order exists (unknown ids are recorded but ignored). */
async function stripeOrderId(ctx: AppContext, evt: StripeEvent): Promise<string | null> {
  const obj = evt.data?.object ?? {};
  const id = obj.metadata?.order_id ?? obj.client_reference_id;
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [order] = await ctx.db.select({ id: orders.id }).from(orders).where(eq(orders.id, id));
  return order?.id ?? null;
}

async function handleCallback(ctx: AppContext, cq: NonNullable<TgUpdate['callback_query']>) {
  const [, action, orderId] = (cq.data ?? '').split(':');
  if (!orderId || !(action && action in SELLER_ACTIONS)) return;
  // Only the seller who owns the order may act on it (callback_data is user-forgeable).
  const [row] = await ctx.db
    .select({ id: orders.id })
    .from(orders)
    .innerJoin(pages, eq(pages.id, orders.pageId))
    .innerJoin(creators, eq(creators.id, pages.creatorId))
    .where(and(eq(orders.id, orderId), eq(creators.telegramUserId, cq.from.id)));
  if (!row) return ctx.integrations.telegram.answerCallback(cq.id, '⛔');
  const r = await applyEvent(ctx, orderId, SELLER_ACTIONS[action as keyof typeof SELLER_ACTIONS]);
  // AC-4.2: second press → no second transition, friendly answer.
  await ctx.integrations.telegram.answerCallback(cq.id, r.ok ? '✅ OK' : `Already ${r.order.status}`);
}

export async function webhookRoutes(app: FastifyInstance, ctx: AppContext) {
  app.post('/webhooks/stripe', async (req, reply) => {
    const sig = req.headers['stripe-signature'];
    const secret = ctx.cfg.STRIPE_WEBHOOK_SECRET;
    if (!verifyStripeSignature(req.rawBody ?? '', typeof sig === 'string' ? sig : undefined, secret)) {
      recordWebhook('stripe', 'invalid_sig');
      throw new ProblemError(400, 'Bad signature'); // AC-3.2
    }
    const evt = req.body as StripeEvent;
    const orderId = await stripeOrderId(ctx, evt);
    const inserted = await ctx.db
      .insert(paymentEvents)
      .values({
        id: uuidv7(),
        provider: 'stripe',
        providerEventId: evt.id,
        orderId,
        type: evt.type,
        payload: evt,
      })
      .onConflictDoNothing()
      .returning({ id: paymentEvents.id });
    if (!inserted.length) {
      recordWebhook('stripe', 'duplicate');
      return reply.send({ received: true, duplicate: true }); // AC-3.3
    }
    const event = STRIPE_EVENTS[evt.type];
    if (orderId && event) await applyEvent(ctx, orderId, { type: event });
    recordWebhook('stripe', 'processed');
    return reply.send({ received: true });
  });

  app.post('/webhooks/telegram', async (req, reply) => {
    const secret = req.headers['x-telegram-bot-api-secret-token'];
    if (typeof secret !== 'string' || !safeEqual(secret, ctx.cfg.TELEGRAM_WEBHOOK_SECRET)) {
      recordWebhook('telegram', 'invalid_sig');
      throw unauthorized();
    }
    const u = req.body as TgUpdate;
    if (u.message?.text?.startsWith('/start') && u.message.from) {
      // Link the seller's chat so order notifications can reach them.
      await ctx.db
        .update(creators)
        .set({ telegramChatId: u.message.chat.id })
        .where(eq(creators.telegramUserId, u.message.from.id));
      await ctx.integrations.telegram.sendMessage(
        u.message.chat.id,
        'Silteme: тапсырыстар осында келеді ✅ / Заказы будут приходить сюда',
      );
    }
    if (u.callback_query) await handleCallback(ctx, u.callback_query);
    recordWebhook('telegram', 'processed');
    return reply.send({ ok: true });
  });
}
