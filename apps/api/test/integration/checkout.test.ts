import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { signStripePayload } from '../../src/integrations/stripe.js';
import { buyer, checkoutReq, createTestEnv, sellerWithProduct, type TestEnv } from '../helpers.js';

let env: TestEnv;
beforeAll(async () => {
  env = await createTestEnv();
});
afterAll(() => env.close());

const stripeHook = (e: TestEnv, event: object, secret = e.rt.ctx.cfg.STRIPE_WEBHOOK_SECRET) => {
  const body = JSON.stringify(event);
  return e.app.inject({
    method: 'POST',
    url: '/v1/webhooks/stripe',
    headers: { 'content-type': 'application/json', 'stripe-signature': signStripePayload(body, secret) },
    payload: body,
  });
};
const paidEvent = (id: string, orderId: string) => ({
  id,
  type: 'checkout.session.completed',
  data: { object: { id: `cs_${orderId}`, metadata: { order_id: orderId } } },
});
const orderStatus = async (e: TestEnv, id: string, token: string) =>
  (await e.app.inject({ method: 'GET', url: `/v1/public/orders/${id}?token=${token}` })).json()
    .status as string;

describe('F3 checkout', () => {
  it('AC-3.1 same Idempotency-Key twice → one order, identical response', async () => {
    const s = await sellerWithProduct(env);
    const a = await env.app.inject(checkoutReq(s.productId, 'idem-key-0001'));
    const b = await env.app.inject(checkoutReq(s.productId, 'idem-key-0001'));
    expect(a.statusCode).toBe(201);
    expect(b.statusCode).toBe(201);
    expect(b.json()).toEqual(a.json());
    const list = await env.app.inject({ method: 'GET', url: '/v1/me/orders', headers: s.auth });
    expect(list.json().items).toHaveLength(1);
    const reuse = await env.app.inject(checkoutReq(s.productId, 'idem-key-0001', { quantity: 2 }));
    expect(reuse.statusCode).toBe(422);
  });

  it('kaspi checkout returns transfer details + reference and masks the phone for the seller', async () => {
    const s = await sellerWithProduct(env);
    const res = await env.app.inject(checkoutReq(s.productId, 'kaspi-0000001', { quantity: 2 }));
    const body = res.json();
    expect(body.next_action.type).toBe('kaspi_transfer');
    expect(body.next_action.amount).toEqual({ amount_minor: 498000, currency: 'KZT' });
    expect(body.next_action.reference).toMatch(/^SLT-/);
    const list = await env.app.inject({ method: 'GET', url: '/v1/me/orders', headers: s.auth });
    const item = list.json().items[0];
    expect(item.buyer_phone_masked).toBe('+7 *** *** 45 67');
    // AC-9.2 (#44): the full number appears only in the owner-scoped buyer_phone field, for one-tap WhatsApp
    expect(item.buyer_phone).toBe(buyer.phone);
    expect(JSON.stringify({ ...item, buyer_phone: undefined })).not.toContain(buyer.phone);
  });

  it('AC-3.2 bad Stripe signature → 400, order unchanged', async () => {
    const s = await sellerWithProduct(env);
    const o = (
      await env.app.inject(checkoutReq(s.productId, 'stripe-sig-01', { payment_method: 'stripe' }))
    ).json();
    const res = await stripeHook(env, paidEvent('evt_bad', o.order_id), 'whsec_attacker');
    expect(res.statusCode).toBe(400);
    expect(await orderStatus(env, o.order_id, o.access_token)).toBe('pending');
  });

  it('AC-3.3 same Stripe event twice → one paid transition, one receipt', async () => {
    const s = await sellerWithProduct(env);
    const o = (
      await env.app.inject(checkoutReq(s.productId, 'stripe-dup-01', { payment_method: 'stripe' }))
    ).json();
    expect(o.next_action.type).toBe('redirect');
    const first = await stripeHook(env, paidEvent('evt_dup_1', o.order_id));
    const second = await stripeHook(env, paidEvent('evt_dup_1', o.order_id));
    expect(first.statusCode).toBe(200);
    expect(second.json().duplicate).toBe(true);
    expect(await orderStatus(env, o.order_id, o.access_token)).toBe('paid');
    env.email.sent.length = 0;
    await env.drain();
    expect(env.email.sent.filter((m) => m.idempotencyKey === `receipt:${o.order_id}`)).toHaveLength(1);
  });

  it('AC-3.4 a buyer can never mark a Kaspi order paid; only the seller can', async () => {
    const s = await sellerWithProduct(env);
    const o = (await env.app.inject(checkoutReq(s.productId, 'kaspi-pay-001'))).json();
    const mark = await env.app.inject({
      method: 'POST',
      url: `/v1/public/orders/${o.order_id}/mark-paid?token=${o.access_token}`,
    });
    expect(mark.json().status).toBe('awaiting_confirmation');
    // Forged Stripe event for a Kaspi order must not pay it either.
    await stripeHook(env, paidEvent('evt_forge_kaspi', o.order_id));
    expect(await orderStatus(env, o.order_id, o.access_token)).toBe('awaiting_confirmation');
    const confirm = await env.app.inject({
      method: 'POST',
      url: `/v1/me/orders/${o.order_id}/transition`,
      headers: { ...s.auth, 'idempotency-key': 'confirm-0001' },
      payload: { action: 'confirm_payment' },
    });
    expect(confirm.json().status).toBe('paid');
  });

  it('wrong buyer token → 404 (no order enumeration)', async () => {
    const s = await sellerWithProduct(env);
    const o = (await env.app.inject(checkoutReq(s.productId, 'token-chk-01'))).json();
    const res = await env.app.inject({
      method: 'GET',
      url: `/v1/public/orders/${o.order_id}?token=not-the-right-token`,
    });
    expect(res.statusCode).toBe(404);
  });

  it('AC-3.5 two concurrent checkouts for the same slot → exactly one 201, the other 409', async () => {
    const s = await sellerWithProduct(env, {
      type: 'consultation',
      title: 'Консультация',
      duration_minutes: 60,
    });
    await env.app.inject({
      method: 'PUT',
      url: `/v1/me/products/${s.productId}/availability`,
      headers: s.auth,
      payload: {
        timezone: 'Asia/Almaty',
        weekly: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, start: '09:00', end: '18:00' })),
      },
    });
    const day = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
    const slots = (
      await env.app.inject({
        method: 'GET',
        url: `/v1/public/products/${s.productId}/slots?from=${day}&to=${day}`,
      })
    ).json().slots;
    const slot = slots[0].start;
    const results = await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        env.app.inject(checkoutReq(s.productId, `race-slot-${i}x`, { slot_start: slot })),
      ),
    );
    const codes = results.map((r) => r.statusCode).sort();
    expect(codes.filter((c) => c === 201)).toHaveLength(1);
    expect(codes.filter((c) => c === 409)).toHaveLength(7);
    const after = (
      await env.app.inject({
        method: 'GET',
        url: `/v1/public/products/${s.productId}/slots?from=${day}&to=${day}`,
      })
    ).json().slots;
    expect(after.map((x: { start: string }) => x.start)).not.toContain(slot); // AC-8.1
  });

  it('off-grid slot times are rejected', async () => {
    const s = await sellerWithProduct(env, { type: 'consultation', title: 'C', duration_minutes: 60 });
    const res = await env.app.inject(
      checkoutReq(s.productId, 'offgrid-0001', {
        slot_start: new Date(Date.now() + 86_400_000).toISOString(),
      }),
    );
    expect(res.statusCode).toBe(409);
  });

  it('stock never goes negative under concurrent checkouts', async () => {
    const s = await sellerWithProduct(env, { stock: 3 });
    const rs = await Promise.all(
      Array.from({ length: 6 }, (_, i) => env.app.inject(checkoutReq(s.productId, `stock-race-${i}x`))),
    );
    expect(rs.filter((r) => r.statusCode === 201)).toHaveLength(3);
    const page = (await env.app.inject({ method: 'GET', url: `/v1/public/pages/${s.handle}` })).json();
    expect(page.products[0].in_stock).toBe(false);
  });

  it('AC-3.6 Stripe outage → no 5xx; buyer is pointed to Kaspi and card option disappears', async () => {
    const e = await createTestEnv();
    const s = await sellerWithProduct(e, {}, 'outage_shop');
    e.stripe.down = true;
    const codes = [];
    for (let i = 0; i < 4; i++) {
      const r = await e.app.inject(checkoutReq(s.productId, `outage-key-${i}`, { payment_method: 'stripe' }));
      codes.push(r.statusCode);
      expect(r.json().fallback).toEqual(['kaspi']);
    }
    expect(codes.every((c) => c === 409)).toBe(true);
    expect(e.stripe.policy.isOpen()).toBe(true);
    await e.rt.ctx.cache.del('page:handle:outage_shop');
    const page = (await e.app.inject({ method: 'GET', url: '/v1/public/pages/outage_shop' })).json();
    expect(page.products[0].payment_methods).toEqual(['kaspi']);
    const kaspi = await e.app.inject(checkoutReq(s.productId, 'outage-kaspi-1'));
    expect(kaspi.statusCode).toBe(201);
    await e.close();
  });

  it('expired orders release their booking and restore stock', async () => {
    const s = await sellerWithProduct(env, { stock: 1 });
    const created = await env.app.inject(checkoutReq(s.productId, 'expire-test-1'));
    expect(created.statusCode, created.body).toBe(201);
    const o = created.json();
    const { expireDueOrders } = await import('../../src/services/orders.js');
    const n = await expireDueOrders(env.rt.ctx, new Date(Date.now() + 25 * 3600_000));
    expect(n).toBeGreaterThanOrEqual(1);
    expect(await orderStatus(env, o.order_id, o.access_token)).toBe('expired');
    const again = await env.app.inject(checkoutReq(s.productId, 'expire-test-2'));
    expect(again.statusCode).toBe(201);
  });
});
