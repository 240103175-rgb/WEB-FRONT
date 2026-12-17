// Worker job handlers. Run by apps/worker (BullMQ) and drained inline in tests.
import { eq, sql } from 'drizzle-orm';
import type { AppContext } from '../context.js';
import { creators, leads, orders, pages, products } from '../db/schema.js';
import { formatMoney } from '../domain/money.js';
import { maskPhone } from '../lib/crypto.js';
import type { JobMap, JobName } from '../lib/queue.js';
import { expireDueOrders, signedDownloadUrl } from '../services/orders.js';

const STATUS_TEXT: Record<string, string> = {
  pending: '🆕 Жаңа тапсырыс / Новый заказ',
  awaiting_confirmation: '💸 Сатып алушы төледі деп белгіледі — Kaspi-ді тексеріңіз',
  paid: '✅ Төленді / Оплачено',
};

async function orderWithSeller(ctx: AppContext, orderId: string) {
  const [row] = await ctx.db
    .select({ order: orders, product: products, page: pages, creator: creators })
    .from(orders)
    .innerJoin(products, eq(products.id, orders.productId))
    .innerJoin(pages, eq(pages.id, orders.pageId))
    .innerJoin(creators, eq(creators.id, pages.creatorId))
    .where(eq(orders.id, orderId));
  return row;
}

async function notifySellerOrder(ctx: AppContext, { orderId }: JobMap['notify_seller_order']) {
  const row = await orderWithSeller(ctx, orderId);
  if (!row?.creator.telegramChatId) return; // seller has not pressed /start yet; dashboard still shows it
  const { order, product } = row;
  const lines = [
    `<b>${STATUS_TEXT[order.status] ?? order.status}</b>`,
    `${product.title} × ${order.quantity} — ${formatMoney(order.totalMinor, order.currency)}`,
    `${order.buyerName}, ${maskPhone(order.buyerPhoneLast4)}`, // masked: no raw PII in chat logs
    `Ref: <code>${order.reference}</code> · ${order.paymentMethod.toUpperCase()}`,
  ];
  const buttons =
    order.paymentMethod === 'kaspi' && ['pending', 'awaiting_confirmation'].includes(order.status)
      ? [
          [
            { text: '✅ Төлем келді', callback_data: `o:confirm_payment:${order.id}` },
            { text: '✖ Бас тарту', callback_data: `o:cancel:${order.id}` },
          ],
        ]
      : order.status === 'paid' && product.type === 'physical'
        ? [[{ text: '📦 Жіберілді', callback_data: `o:fulfill:${order.id}` }]]
        : undefined;
  await ctx.integrations.telegram.sendMessage(row.creator.telegramChatId, lines.join('\n'), buttons);
}

async function sendReceipt(ctx: AppContext, { orderId }: JobMap['send_receipt']) {
  const row = await orderWithSeller(ctx, orderId);
  if (!row?.order.buyerEmailEnc) return;
  const email = ctx.pii.decrypt(row.order.buyerEmailEnc);
  const download =
    row.product.type === 'digital' && row.product.digitalFileKey
      ? `<p><a href="${signedDownloadUrl(ctx, row.product.digitalFileKey, orderId, 86_400)}">Жүктеу / Скачать</a></p>`
      : '';
  await ctx.integrations.email.send({
    to: email,
    subject: `Silteme: ${row.product.title} (${row.order.reference})`,
    html: `<p>Рахмет! Спасибо за заказ.</p><p>${row.product.title} — ${formatMoney(row.order.totalMinor, row.order.currency)}</p>${download}`,
    idempotencyKey: `receipt:${orderId}`,
  });
}

async function sendLeadMagnet(ctx: AppContext, { leadId }: JobMap['send_lead_magnet']) {
  const [row] = await ctx.db
    .select({ lead: leads, page: pages })
    .from(leads)
    .innerJoin(pages, eq(pages.id, leads.pageId))
    .where(eq(leads.id, leadId));
  if (!row?.lead.emailEnc || !row.page.leadMagnet) return;
  await ctx.integrations.email.send({
    to: ctx.pii.decrypt(row.lead.emailEnc),
    subject: row.page.leadMagnet.title,
    html: `<p>${row.page.title}</p>${row.page.leadMagnet.file_url ? `<p><a href="${row.page.leadMagnet.file_url}">⬇</a></p>` : ''}`,
    idempotencyKey: `magnet:${leadId}`,
  });
}

type ClickEvt = {
  page_id: string;
  kind: string;
  target_id: string | null;
  session_id: string;
  utm: string | null;
  ts: number;
};

/** Drain the Redis buffer in batches → raw events + daily rollup, 2 set-based statements per batch. */
export async function flushClicks(ctx: AppContext, batch = 1000): Promise<number> {
  let total = 0;
  for (;;) {
    const raw = await ctx.cache.takeEvents('clicks', batch);
    if (!raw.length) return total;
    const json = JSON.stringify(raw.map((r) => JSON.parse(r) as ClickEvt));
    const rows = sql`jsonb_to_recordset(${json}::jsonb)
      AS x(page_id uuid, kind text, target_id uuid, session_id text, utm text, ts bigint)`;
    await ctx.db.transaction(async (tx) => {
      await tx.execute(sql`INSERT INTO click_events (page_id, kind, target_id, session_id, utm_source, occurred_at)
        SELECT page_id, kind, target_id, session_id, utm, to_timestamp(ts / 1000.0) FROM ${rows}`);
      await tx.execute(sql`INSERT INTO click_daily (page_id, day, kind, target_id, utm_source, count)
        SELECT page_id, (to_timestamp(ts / 1000.0) AT TIME ZONE 'UTC')::date, kind, target_id,
               coalesce(utm, 'direct'), count(*)::int
        FROM ${rows} GROUP BY 1, 2, 3, 4, 5
        ON CONFLICT (page_id, day, kind, coalesce(target_id, '00000000-0000-0000-0000-000000000000'::uuid), utm_source)
        DO UPDATE SET count = click_daily.count + EXCLUDED.count`);
    });
    total += raw.length;
  }
}

export async function runJob(ctx: AppContext, name: JobName, data: unknown): Promise<void> {
  switch (name) {
    case 'notify_seller_order':
      return notifySellerOrder(ctx, data as JobMap['notify_seller_order']);
    case 'send_receipt':
      return sendReceipt(ctx, data as JobMap['send_receipt']);
    case 'send_lead_magnet':
      return sendLeadMagnet(ctx, data as JobMap['send_lead_magnet']);
    case 'flush_clicks':
      await flushClicks(ctx);
      return;
    case 'expire_orders':
      await expireDueOrders(ctx);
      return;
  }
}
