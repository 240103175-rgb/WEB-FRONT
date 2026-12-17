// #44 seller tools: Kaspi Gold, buyer phone for WhatsApp, product reorder, uploads (MIME, size, IDOR).
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buyer, checkoutReq, createTestEnv, sellerWithProduct, type TestEnv } from '../helpers.js';

let env: TestEnv;
beforeAll(async () => {
  env = await createTestEnv({ UPLOAD_DIR: mkdtempSync(join(tmpdir(), 'silteme-up-')) });
});
afterAll(() => env.close());

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const PDF = Buffer.from('%PDF-1.7\n%test\n');

async function presign(auth: Record<string, string>, payload: object) {
  return env.app.inject({ method: 'POST', url: '/v1/me/uploads', headers: auth, payload });
}

/** Send the presigned POST exactly as a browser would (multipart, file last). */
async function postUpload(target: { fields: Record<string, string> }, bytes: Buffer, type: string) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(target.fields)) fd.append(k, v);
  fd.append('file', new Blob([new Uint8Array(bytes)], { type }), 'f');
  const req = new Request('http://x', { method: 'POST', body: fd });
  return env.app.inject({
    method: 'POST',
    url: '/v1/dev-uploads',
    headers: { 'content-type': req.headers.get('content-type')! },
    payload: Buffer.from(await req.arrayBuffer()),
  });
}

describe('#44 Kaspi Gold number', () => {
  it('is saved, validated as +7XXXXXXXXXX and returned to the buyer in the Kaspi next action', async () => {
    const s = await sellerWithProduct(env);
    const bad = await env.app.inject({
      method: 'PATCH',
      url: '/v1/me/page',
      headers: s.auth,
      payload: { kaspi: { gold_phone: '8701' } },
    });
    expect(bad.statusCode).toBe(422);
    await env.app.inject({
      method: 'PATCH',
      url: '/v1/me/page',
      headers: s.auth,
      payload: { kaspi: { gold_phone: '+77015554433' } },
    });
    const o = (await env.app.inject(checkoutReq(s.productId, 'gold-phone-01'))).json();
    expect(o.next_action.kaspi.gold_phone).toBe('+77015554433');
  });
});

describe('#44 buyer phone for one-tap WhatsApp', () => {
  it('the owner sees the full phone; public order status never does', async () => {
    const s = await sellerWithProduct(env);
    const o = (await env.app.inject(checkoutReq(s.productId, 'buyer-phone-01'))).json();
    const list = (await env.app.inject({ method: 'GET', url: '/v1/me/orders', headers: s.auth })).json();
    expect(list.items[0].buyer_phone).toBe(buyer.phone);
    expect(list.items[0].buyer_phone_masked).toContain('45 67');
    const pub = await env.app.inject({
      method: 'GET',
      url: `/v1/public/orders/${o.order_id}?token=${o.access_token}`,
    });
    expect(pub.body).not.toContain(buyer.phone);
  });

  it('another seller cannot list or transition it (IDOR)', async () => {
    const owner = await sellerWithProduct(env);
    const o = (await env.app.inject(checkoutReq(owner.productId, 'buyer-phone-02'))).json();
    const other = await sellerWithProduct(env);
    const list = (await env.app.inject({ method: 'GET', url: '/v1/me/orders', headers: other.auth })).json();
    expect(JSON.stringify(list)).not.toContain(buyer.phone);
    const t = await env.app.inject({
      method: 'POST',
      url: `/v1/me/orders/${o.order_id}/transition`,
      headers: { ...other.auth, 'idempotency-key': 'idor-transition-1' },
      payload: { action: 'cancel' },
    });
    expect(t.statusCode).toBe(404);
  });
});

describe('#44 product reorder', () => {
  it('reorders own products and ignores ids of other sellers', async () => {
    const s = await sellerWithProduct(env);
    const second = await env.app.inject({
      method: 'POST',
      url: '/v1/me/products',
      headers: s.auth,
      payload: { type: 'physical', title: 'Second', price: { amount_minor: 100, currency: 'KZT' } },
    });
    const other = await sellerWithProduct(env);
    const ids = [second.json().id, other.productId, s.productId];
    const r = await env.app.inject({
      method: 'PUT',
      url: '/v1/me/products/order',
      headers: s.auth,
      payload: { ids },
    });
    expect(r.statusCode).toBe(204);
    const mine = (await env.app.inject({ method: 'GET', url: '/v1/me/products', headers: s.auth })).json();
    expect(mine.map((p: { title: string }) => p.title)).toEqual(['Second', 'Лаванда сабыны']);
    const theirs = (
      await env.app.inject({ method: 'GET', url: '/v1/me/products', headers: other.auth })
    ).json();
    expect(theirs[0].position).toBe(0); // untouched
    const page = (await env.app.inject({ method: 'GET', url: `/v1/public/pages/${s.handle}` })).json();
    expect(page.products[0].title).toBe('Second'); // cache invalidated (I4)
  });
});

describe('#44 uploads', () => {
  it('rejects unsupported types and oversize files before signing', async () => {
    const s = await sellerWithProduct(env);
    const svg = await presign(s.auth, { kind: 'image', content_type: 'image/svg+xml', size: 10 });
    expect(svg.statusCode).toBe(400);
    const pdfAsImage = await presign(s.auth, { kind: 'image', content_type: 'application/pdf', size: 10 });
    expect(pdfAsImage.statusCode).toBe(400);
    const big = await presign(s.auth, { kind: 'image', content_type: 'image/png', size: 6 * 1024 * 1024 });
    expect(big.statusCode).toBe(400);
    const anon = await env.app.inject({
      method: 'POST',
      url: '/v1/me/uploads',
      payload: { kind: 'image', content_type: 'image/png', size: 10 },
    });
    expect(anon.statusCode).toBe(401);
  });

  it('image: upload → public URL serves it; bytes that lie about their type are refused', async () => {
    const s = await sellerWithProduct(env);
    const t = (await presign(s.auth, { kind: 'image', content_type: 'image/png', size: PNG.length })).json();
    expect(t.key).toMatch(/^pub\/u\/[0-9a-f-]{36}\//);
    expect((await postUpload(t, PDF, 'image/png')).statusCode).toBe(400); // PDF bytes declared as PNG
    expect((await postUpload(t, PNG, 'image/png')).statusCode).toBe(204);
    const get = await env.app.inject({ method: 'GET', url: new URL(t.public_url).pathname });
    expect(get.statusCode).toBe(200);
    expect(get.headers['content-type']).toBe('image/png');
  });

  it('a tampered policy (bigger limit) is refused', async () => {
    const s = await sellerWithProduct(env);
    const t = (await presign(s.auth, { kind: 'image', content_type: 'image/png', size: PNG.length })).json();
    t.fields['x-max-bytes'] = String(50 * 1024 * 1024);
    expect((await postUpload(t, PNG, 'image/png')).statusCode).toBe(403);
  });

  it('private PDF: no public access; a product can only reference its own seller’s file (IDOR)', async () => {
    const owner = await sellerWithProduct(env);
    const t = (
      await presign(owner.auth, { kind: 'file', content_type: 'application/pdf', size: PDF.length })
    ).json();
    expect(t.public_url).toBeNull();
    expect((await postUpload(t, PDF, 'application/pdf')).statusCode).toBe(204);
    const direct = await env.app.inject({ method: 'GET', url: `/v1/files/${t.key}` });
    expect(direct.statusCode).toBe(403);

    const thief = await sellerWithProduct(env);
    const steal = await env.app.inject({
      method: 'POST',
      url: '/v1/me/products',
      headers: thief.auth,
      payload: {
        type: 'digital',
        title: 'Stolen',
        price: { amount_minor: 100, currency: 'KZT' },
        digital_file_key: t.key,
      },
    });
    expect(steal.statusCode).toBe(403);
    const mine = await env.app.inject({
      method: 'POST',
      url: '/v1/me/products',
      headers: owner.auth,
      payload: {
        type: 'digital',
        title: 'Guide',
        price: { amount_minor: 100, currency: 'KZT' },
        digital_file_key: t.key,
      },
    });
    expect(mine.statusCode).toBe(201);
  });

  it('path traversal keys are not served', async () => {
    const r = await env.app.inject({ method: 'GET', url: '/v1/files/..%2F..%2Fpackage.json' });
    expect(r.statusCode).toBe(404);
  });
});
