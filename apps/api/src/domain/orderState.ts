// Order state machine (DATA_MODEL.md). Pure: the only place that decides legal transitions.
import type { OrderStatusDb } from '../db/schema.js';

export type OrderEvent =
  | { type: 'stripe_paid' } // verified Stripe webhook only
  | { type: 'stripe_failed' }
  | { type: 'buyer_marked_paid' } // Kaspi "I paid" — never makes an order paid by itself
  | { type: 'seller_confirm_payment' }
  | { type: 'seller_fulfill' }
  | { type: 'seller_cancel' }
  | { type: 'expire' };

type Table = Partial<Record<OrderStatusDb, Partial<Record<OrderEvent['type'], OrderStatusDb>>>>;

const TRANSITIONS: Table = {
  pending: {
    stripe_paid: 'paid',
    stripe_failed: 'failed',
    buyer_marked_paid: 'awaiting_confirmation',
    seller_confirm_payment: 'paid', // seller saw the Kaspi transfer before the buyer tapped "I paid"
    expire: 'expired',
    seller_cancel: 'cancelled',
  },
  awaiting_confirmation: {
    seller_confirm_payment: 'paid',
    seller_cancel: 'cancelled',
    expire: 'expired',
  },
  paid: { seller_fulfill: 'fulfilled', seller_cancel: 'cancelled' },
};

export function nextStatus(
  current: OrderStatusDb,
  event: OrderEvent,
  method: 'stripe' | 'kaspi',
): OrderStatusDb | null {
  // Invariant #1: Kaspi orders only become paid via the seller; Stripe orders only via webhook.
  if (event.type === 'seller_confirm_payment' && method !== 'kaspi') return null;
  if ((event.type === 'stripe_paid' || event.type === 'stripe_failed') && method !== 'stripe') return null;
  if (event.type === 'buyer_marked_paid' && method !== 'kaspi') return null;
  return TRANSITIONS[current]?.[event.type] ?? null;
}

export const SELLER_ACTIONS = {
  confirm_payment: { type: 'seller_confirm_payment' },
  fulfill: { type: 'seller_fulfill' },
  cancel: { type: 'seller_cancel' },
} as const satisfies Record<string, OrderEvent>;

export const ORDER_TTL_MS = { stripe: 30 * 60_000, kaspi: 24 * 60 * 60_000 } as const;
