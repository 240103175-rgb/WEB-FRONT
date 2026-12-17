import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestEnv, sellerWithProduct, type TestEnv } from '../helpers.js';

let env: TestEnv;
beforeAll(async () => {
  env = await createTestEnv();
});
afterAll(() => env.close());

describe('F1 public page', () => {
  it('AC-1.1 renders published page with links + products and cache headers', async () => {
    const s = await sellerWithProduct(env, {}, 'aru_shop');
    await env.app.inject({
      method: 'POST',
      url: '/v1/me/links',
      headers: s.auth,
      payload: { title: 'IG', url: 'https://instagram.com/aru' },
    });
    const res = await env.app.inject({ method: 'GET', url: '/v1/public/pages/aru_shop' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toContain('s-maxage=60');
    const page = res.json();
    expect(page.links).toHaveLength(1);
    expect(page.products[0].price).toEqual({ amount_minor: 249000, currency: 'KZT' });
    expect(page.show_badge).toBe(true);
    expect(page).not.toHaveProperty('version');
  });

  it('AC-1.2 a cached page read issues zero SQL statements', async () => {
    await env.app.inject({ method: 'GET', url: '/v1/public/pages/aru_shop' }); // warm
    const before = env.rt.ctx.database.queryCount();
    for (let i = 0; i < 20; i++) await env.app.inject({ method: 'GET', url: '/v1/public/pages/aru_shop' });
    expect(env.rt.ctx.database.queryCount()).toBe(before);
  });

  it('AC-1.3 an edit is visible on the next read (version bump invalidates cache)', async () => {
    const s = await sellerWithProduct(env, {}, 'edit_shop');
    await env.app.inject({ method: 'GET', url: '/v1/public/pages/edit_shop' });
    await env.app.inject({
      method: 'PATCH',
      url: '/v1/me/page',
      headers: s.auth,
      payload: { bio: 'Жаңа био' },
    });
    const res = await env.app.inject({ method: 'GET', url: '/v1/public/pages/edit_shop' });
    expect(res.json().bio).toBe('Жаңа био');
  });

  it('AC-1.4 unknown or unpublished handle → 404 problem without stack trace', async () => {
    const res = await env.app.inject({ method: 'GET', url: '/v1/public/pages/nobody_here' });
    expect(res.statusCode).toBe(404);
    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(res.body).not.toContain('at ');
    const bad = await env.app.inject({ method: 'GET', url: '/v1/public/pages/BAD!' });
    expect(bad.statusCode).toBe(422);
  });

  it('ETag → 304 Not Modified', async () => {
    const first = await env.app.inject({ method: 'GET', url: '/v1/public/pages/aru_shop' });
    const res = await env.app.inject({
      method: 'GET',
      url: '/v1/public/pages/aru_shop',
      headers: { 'if-none-match': first.headers.etag as string },
    });
    expect(res.statusCode).toBe(304);
  });

  it('handle collisions → 409; reserved handles → 422', async () => {
    const s = await sellerWithProduct(env, {}, 'other_shop');
    const taken = await env.app.inject({
      method: 'PATCH',
      url: '/v1/me/page',
      headers: s.auth,
      payload: { handle: 'aru_shop' },
    });
    expect(taken.statusCode).toBe(409);
    const reserved = await env.app.inject({
      method: 'PATCH',
      url: '/v1/me/page',
      headers: s.auth,
      payload: { handle: 'admin' },
    });
    expect(reserved.statusCode).toBe(422);
  });

  it('per-IP rate limit on beacons → 429 with Retry-After', async () => {
    const tight = await createTestEnv({ RATE_LIMIT_PUBLIC_PER_MIN: 1 });
    await sellerWithProduct(tight, {}, 'rl_shop');
    const send = () =>
      tight.app.inject({
        method: 'POST',
        url: '/v1/public/pages/rl_shop/events',
        payload: { kind: 'view', session_id: 's' },
      });
    const codes = [];
    for (let i = 0; i < 7; i++) codes.push((await send()).statusCode);
    expect(codes.slice(0, 5)).toEqual([202, 202, 202, 202, 202]);
    const last = await send();
    expect(last.statusCode).toBe(429);
    expect(last.headers['retry-after']).toBeDefined();
    await tight.close();
  });
});
