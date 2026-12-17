// #34 game-day findings: a database outage must look like a retryable 503 (not a 500), and readiness
// must fail fast so the pod leaves the load balancer instead of hanging requests.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { isDbUnavailable, withDeadline } from '../../src/lib/resilience.js';
import { checkoutReq, createTestEnv, sellerWithProduct, type TestEnv } from '../helpers.js';

let env: TestEnv;
beforeAll(async () => {
  env = await createTestEnv();
});
afterAll(() => env.close());

const refused = () =>
  Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:5432'), { code: 'ECONNREFUSED' });

/** Every Drizzle entry point throws as if Postgres were down; restore() puts the real one back. */
let dbCalls = 0;
function breakDb() {
  const ctx = env.rt.ctx as { db: object; database: { query: unknown } };
  const realDb = ctx.db;
  const realQuery = ctx.database.query;
  ctx.db = new Proxy(realDb, {
    get: (t, k) => {
      const v = Reflect.get(t, k);
      return typeof v === 'function'
        ? () => {
            dbCalls++;
            throw refused();
          }
        : v;
    },
  });
  ctx.database.query = () => new Promise(() => {}); // a dead socket: never answers
  return () => {
    ctx.db = realDb;
    ctx.database.query = realQuery;
  };
}

describe('isDbUnavailable', () => {
  it('recognises connection and recovery errors, including wrapped causes', () => {
    expect(isDbUnavailable(refused())).toBe(true);
    expect(isDbUnavailable({ code: '57P03' })).toBe(true);
    expect(isDbUnavailable(new Error('wrapped', { cause: { code: 'CONNECT_TIMEOUT' } }))).toBe(true);
    expect(isDbUnavailable({ code: '23505' })).toBe(false); // unique violation is a real bug/conflict
    expect(isDbUnavailable(new Error('boom'))).toBe(false);
  });

  it('withDeadline rejects a hung promise', async () => {
    await expect(withDeadline(new Promise(() => {}), 20)).rejects.toThrow(/deadline/);
    await expect(withDeadline(Promise.resolve(1), 20)).resolves.toBe(1);
  });
});

describe('API during a database outage', () => {
  it('checkout returns 503 + Retry-After, then succeeds idempotently with the same key after recovery', async () => {
    const s = await sellerWithProduct(env);
    const key = 'outage-key-0001';
    const restore = breakDb();
    const down = await env.app.inject(checkoutReq(s.productId, key));
    restore();
    expect(down.statusCode).toBe(503);
    expect(down.headers['retry-after']).toBe('5');
    // Recovery is noticed by the next readiness probe (kubelet polls it), which reopens the write gate.
    expect((await env.app.inject({ method: 'GET', url: '/readyz' })).statusCode).toBe(200);
    expect(down.headers['content-type']).toMatch(/problem\+json/);
    expect(down.json().title).toBe('Service Unavailable');

    const first = await env.app.inject(checkoutReq(s.productId, key));
    const retry = await env.app.inject(checkoutReq(s.productId, key));
    expect(first.statusCode).toBe(201);
    expect(retry.json().order_id).toBe(first.json().order_id); // no duplicate order
  });

  it('fails writes fast while the DB is known down, lets a trial through, and reopens on recovery', async () => {
    const s = await sellerWithProduct(env);
    const pageUrl = `/v1/public/pages/${s.handle}`;
    expect((await env.app.inject({ method: 'GET', url: pageUrl })).statusCode).toBe(200); // warm cache
    const restore = breakDb();
    const first = await env.app.inject(checkoutReq(s.productId, 'gate-key-0001'));
    expect(first.statusCode).toBe(503); // real attempt hits the dead DB, trips the gate
    const before = dbCalls;
    const t = Date.now();
    const fast = await env.app.inject(checkoutReq(s.productId, 'gate-key-0002'));
    expect(fast.statusCode).toBe(503);
    expect(fast.headers['retry-after']).toBe('2');
    expect(dbCalls).toBe(before); // never reached the database
    expect(Date.now() - t).toBeLessThan(200);
    const read = await env.app.inject({ method: 'GET', url: pageUrl });
    expect(read.statusCode).toBe(200); // reads are not gated: the public page comes from cache
    restore();
    expect((await env.app.inject({ method: 'GET', url: '/readyz' })).statusCode).toBe(200);
    const ok = await env.app.inject(checkoutReq(s.productId, 'gate-key-0002'));
    expect(ok.statusCode).toBe(201);
  });

  it('#86: readyz stays 200 when the DB hangs (pods keep serving cached reads); /healthz/db reports 503', async () => {
    const s = await sellerWithProduct(env);
    const restore = breakDb();
    const t = Date.now();
    const ready = await env.app.inject({ method: 'GET', url: '/readyz' });
    const ms = Date.now() - t;
    const deep = await env.app.inject({ method: 'GET', url: '/healthz/db' });
    const live = await env.app.inject({ method: 'GET', url: '/healthz' });
    const write = await env.app.inject(checkoutReq(s.productId, 'readyz-86-0001'));
    restore();
    await env.app.inject({ method: 'GET', url: '/readyz' }); // reopen the write gate for later tests
    expect(ready.statusCode).toBe(200); // one shared DB outage must not empty the Service of every pod
    expect(ready.json()).toMatchObject({ ok: true, db: 'down' });
    expect(ms).toBeLessThan(2000);
    expect(deep.statusCode).toBe(503); // alerts / dashboards still see the outage
    expect(live.statusCode).toBe(200);
    expect(write.statusCode).toBe(503); // writes still fail fast and retryable
    expect(write.headers['retry-after']).toBe('2');
  });
});
