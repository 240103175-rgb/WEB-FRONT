import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { checkoutReq, createTestEnv, sellerWithProduct, signup, type TestEnv } from '../helpers.js';

let env: TestEnv;
beforeAll(async () => {
  env = await createTestEnv();
});
afterAll(() => env.close());

const tg = (e: TestEnv, update: object) =>
  e.app.inject({
    method: 'POST',
    url: '/v1/webhooks/telegram',
    headers: { 'x-telegram-bot-api-secret-token': e.rt.ctx.cfg.TELEGRAM_WEBHOOK_SECRET },
    payload: update,
  });

describe('F4 Telegram seller bot', () => {
  it('AC-4.1 new order → seller gets a message with masked phone and inline buttons', async () => {
    const s = await sellerWithProduct(env);
    const o = (await env.app.inject(checkoutReq(s.productId, 'tg-notify-01'))).json();
    env.telegram.sent.length = 0;
    await env.drain();
    const msg = env.telegram.sent.find((m) => m.chatId === s.chatId);
    expect(msg?.text).toContain('+7 *** *** 45 67');
    expect(msg?.text).not.toContain('+77011234567');
    expect(msg?.buttons?.[0]?.[0]?.callback_data).toBe(`o:confirm_payment:${o.order_id}`);
  });

  it('AC-4.2 pressing "Confirm payment" twice → one transition, second answer says already', async () => {
    const s = await sellerWithProduct(env);
    const o = (await env.app.inject(checkoutReq(s.productId, 'tg-twice-001'))).json();
    const cb = (id: string) => ({
      callback_query: { id, from: { id: s.telegramId }, data: `o:confirm_payment:${o.order_id}` },
    });
    await tg(env, cb('cb1'));
    await tg(env, cb('cb2'));
    expect(env.telegram.answers.find((a) => a.id === 'cb1')?.text).toContain('OK');
    expect(env.telegram.answers.find((a) => a.id === 'cb2')?.text).toContain('Already paid');
  });

  it('a different Telegram user cannot confirm someone else’s order (forged callback)', async () => {
    const s = await sellerWithProduct(env);
    const o = (await env.app.inject(checkoutReq(s.productId, 'tg-forge-001'))).json();
    await tg(env, {
      callback_query: { id: 'evil', from: { id: 999_999 }, data: `o:confirm_payment:${o.order_id}` },
    });
    expect(env.telegram.answers.find((a) => a.id === 'evil')?.text).toBe('⛔');
    const st = await env.app.inject({
      method: 'GET',
      url: `/v1/public/orders/${o.order_id}?token=${o.access_token}`,
    });
    expect(st.json().status).toBe('pending');
  });

  it('wrong webhook secret → 401', async () => {
    const res = await env.app.inject({
      method: 'POST',
      url: '/v1/webhooks/telegram',
      headers: { 'x-telegram-bot-api-secret-token': 'nope' },
      payload: {},
    });
    expect(res.statusCode).toBe(401);
  });
});

describe('IDOR / auth (red-team checks)', () => {
  it('seller B cannot read or transition seller A orders, links or products', async () => {
    const a = await sellerWithProduct(env);
    const b = await signup(env);
    const o = (await env.app.inject(checkoutReq(a.productId, 'idor-check-01'))).json();
    const tr = await env.app.inject({
      method: 'POST',
      url: `/v1/me/orders/${o.order_id}/transition`,
      headers: { ...b.auth, 'idempotency-key': 'idor-trans-01' },
      payload: { action: 'confirm_payment' },
    });
    expect(tr.statusCode).toBe(404);
    const patch = await env.app.inject({
      method: 'PATCH',
      url: `/v1/me/products/${a.productId}`,
      headers: b.auth,
      payload: { type: 'physical', title: 'pwned', price: { amount_minor: 1, currency: 'KZT' } },
    });
    expect(patch.statusCode).toBe(404);
    const bOrders = await env.app.inject({ method: 'GET', url: '/v1/me/orders', headers: b.auth });
    expect(bOrders.json().items).toHaveLength(0);
  });

  it('missing / forged JWT → 401; forged Telegram login → 401', async () => {
    expect((await env.app.inject({ method: 'GET', url: '/v1/me/page' })).statusCode).toBe(401);
    expect(
      (
        await env.app.inject({
          method: 'GET',
          url: '/v1/me/page',
          headers: { authorization: 'Bearer x.y.z' },
        })
      ).statusCode,
    ).toBe(401);
    const forged = await env.app.inject({
      method: 'POST',
      url: '/v1/auth/telegram',
      payload: { id: 1, auth_date: Math.floor(Date.now() / 1000), hash: 'deadbeef' },
    });
    expect(forged.statusCode).toBe(401);
  });

  it('illegal seller transition → 409', async () => {
    const s = await sellerWithProduct(env);
    const o = (await env.app.inject(checkoutReq(s.productId, 'illegal-tr-01'))).json();
    const res = await env.app.inject({
      method: 'POST',
      url: `/v1/me/orders/${o.order_id}/transition`,
      headers: { ...s.auth, 'idempotency-key': 'illegal-tr-01' },
      payload: { action: 'fulfill' },
    });
    expect(res.statusCode).toBe(409);
  });
});

describe('F5 leads + F6 attribution + growth loop', () => {
  it('AC-5.1 lead stored + magnet queued; duplicate email → same id', async () => {
    const s = await sellerWithProduct(env, {}, 'lead_shop');
    const send = (key: string, email: string) =>
      env.app.inject({
        method: 'POST',
        url: '/v1/public/pages/lead_shop/leads',
        headers: { 'idempotency-key': key },
        payload: { email, consent: true },
      });
    const a = await send('lead-key-0001', 'a@b.kz');
    const b = await send('lead-key-0002', 'A@B.kz');
    expect(a.statusCode).toBe(201);
    expect(b.json().id).toBe(a.json().id);
    const list = await env.app.inject({ method: 'GET', url: '/v1/me/leads', headers: s.auth });
    expect(list.json().items).toHaveLength(1);
  });

  it('AC-5.2 missing consent → 422', async () => {
    await sellerWithProduct(env, {}, 'lead_shop2');
    const res = await env.app.inject({
      method: 'POST',
      url: '/v1/public/pages/lead_shop2/leads',
      headers: { 'idempotency-key': 'lead-key-0003' },
      payload: { email: 'x@y.kz' },
    });
    expect(res.statusCode).toBe(422);
  });

  it('AC-6.1 UTM visit + order → attributed in analytics by source', async () => {
    const s = await sellerWithProduct(env, {}, 'utm_shop');
    for (let i = 0; i < 3; i++) {
      await env.app.inject({
        method: 'POST',
        url: '/v1/public/pages/utm_shop/events',
        payload: { kind: 'view', session_id: `s${i}`, utm: { source: 'reels_12' } },
      });
    }
    await env.app.inject({
      method: 'POST',
      url: '/v1/public/pages/utm_shop/events',
      payload: {
        kind: 'product_click',
        target_id: s.productId,
        session_id: 's0',
        utm: { source: 'reels_12' },
      },
    });
    await env.app.inject(checkoutReq(s.productId, 'utm-order-001', { utm_source: 'reels_12' }));
    await env.rt.ctx.queue.enqueue('flush_clicks', {});
    await env.drain();
    const today = new Date().toISOString().slice(0, 10);
    const a = (
      await env.app.inject({
        method: 'GET',
        url: `/v1/me/analytics/summary?from=${today}&to=${today}`,
        headers: s.auth,
      })
    ).json();
    const reels = a.by_source.find((r: { source: string }) => r.source === 'reels_12');
    expect(reels).toEqual({ source: 'reels_12', views: 3, clicks: 1, orders: 1 });
    expect(a.top_targets[0]).toMatchObject({ target_id: s.productId, clicks: 1, title: 'Лаванда сабыны' });
  });

  it('referral: signing up with ?ref=<handle> records the referral (growth loop)', async () => {
    await sellerWithProduct(env, {}, 'ref_source');
    const { signTelegramLogin } = await import('../../src/integrations/telegram.js');
    const payload = {
      ...signTelegramLogin(
        { id: 777_001, auth_date: Math.floor(Date.now() / 1000) },
        env.rt.ctx.cfg.TELEGRAM_BOT_TOKEN,
      ),
      ref: 'ref_source',
    };
    expect((await env.app.inject({ method: 'POST', url: '/v1/auth/telegram', payload })).statusCode).toBe(
      200,
    );
    const rows = await env.rt.ctx.database.query<{ n: number }>('SELECT count(*)::int AS n FROM referrals');
    expect(rows[0]!.n).toBe(1);
  });
});

describe('F7 AI page builder', () => {
  it('returns kk + ru drafts and never invents prices', async () => {
    const s = await signup(env);
    const res = await env.app.inject({
      method: 'POST',
      url: '/v1/me/ai/page-draft',
      headers: s.auth,
      payload: { source_text: 'Қолдан жасалған сабын. Лаванда 2 490 тг' },
    });
    const d = res.json();
    expect(Object.keys(d.bio).sort()).toEqual(['kk', 'ru']);
    expect(d.products[0].suggested_price).toEqual({ amount_minor: 249000, currency: 'KZT' });
  });
  it('AI outage → 503 problem so the UI falls back to manual editing', async () => {
    const e = await createTestEnv();
    const s = await signup(e);
    (e.rt.ctx.integrations.ai as unknown as { down: boolean }).down = true;
    const res = await e.app.inject({
      method: 'POST',
      url: '/v1/me/ai/page-draft',
      headers: s.auth,
      payload: { source_text: 'some seller text here' },
    });
    expect(res.statusCode).toBe(503);
    await e.close();
  });
});
