import { describe, expect, it } from 'vitest';
import { nextStatus } from '../../src/domain/orderState.js';

describe('order state machine (invariant #1)', () => {
  it('kaspi: buyer "I paid" only reaches awaiting_confirmation', () => {
    expect(nextStatus('pending', { type: 'buyer_marked_paid' }, 'kaspi')).toBe('awaiting_confirmation');
    expect(nextStatus('awaiting_confirmation', { type: 'buyer_marked_paid' }, 'kaspi')).toBeNull();
  });
  it('kaspi: only the seller confirms payment', () => {
    expect(nextStatus('awaiting_confirmation', { type: 'seller_confirm_payment' }, 'kaspi')).toBe('paid');
    expect(nextStatus('pending', { type: 'stripe_paid' }, 'kaspi')).toBeNull();
  });
  it('stripe: only the webhook pays; the seller cannot "confirm" a card order', () => {
    expect(nextStatus('pending', { type: 'stripe_paid' }, 'stripe')).toBe('paid');
    expect(nextStatus('pending', { type: 'seller_confirm_payment' }, 'stripe')).toBeNull();
    expect(nextStatus('pending', { type: 'buyer_marked_paid' }, 'stripe')).toBeNull();
  });
  it('terminal states do not move', () => {
    for (const s of ['fulfilled', 'cancelled', 'expired', 'failed'] as const) {
      expect(nextStatus(s, { type: 'seller_confirm_payment' }, 'kaspi')).toBeNull();
      expect(nextStatus(s, { type: 'stripe_paid' }, 'stripe')).toBeNull();
    }
  });
  it('paid → fulfilled, never back to pending', () => {
    expect(nextStatus('paid', { type: 'seller_fulfill' }, 'kaspi')).toBe('fulfilled');
    expect(nextStatus('paid', { type: 'expire' }, 'kaspi')).toBeNull();
  });
});
