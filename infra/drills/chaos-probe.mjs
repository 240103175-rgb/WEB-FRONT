#!/usr/bin/env node
// Steady synthetic traffic for game days: records a per-second timeline of status classes so the
// blast radius, detection and recovery time of a fault can be measured. Mock external APIs only.
//
//   node infra/drills/chaos-probe.mjs --api http://localhost:4200 --seconds 90 --rps 20 --out timeline.json
//
// Mix per tick: public page GET (cached read), checkout POST with Idempotency-Key (write), and /readyz.
// Every checkout key is recorded, so after recovery the same keys can be replayed to prove no duplicates.
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

const { values: a } = parseArgs({
  options: {
    api: { type: 'string', default: 'http://localhost:4200' },
    seconds: { type: 'string', default: '90' },
    rps: { type: 'string', default: '20' },
    handle: { type: 'string', default: 'loadtest_0001' },
    out: { type: 'string', default: 'timeline.json' },
    payment: { type: 'string', default: 'kaspi' }, // kaspi | stripe (stripe exercises the external provider path)
    'write-timeout': { type: 'string', default: '5000' },
  },
});
const API = a.api;
const SECONDS = Number(a.seconds);
const RPS = Number(a.rps);
const WRITE_TIMEOUT = Number(a['write-timeout']);

const page = await (await fetch(`${API}/v1/public/pages/${a.handle}`)).json();
const product = page.products.find((p) => p.type !== 'consultation');
if (!product) throw new Error('seed page has no sellable product');

const t0 = Date.now();
const buckets = new Map(); // second -> {read:{ok,err}, write:{ok,err}, ready, latMs[]}
const keys = [];
const sec = () => Math.floor((Date.now() - t0) / 1000);
const bucket = (s) => {
  if (!buckets.has(s))
    buckets.set(s, { read_ok: 0, read_err: 0, write_ok: 0, write_err: 0, ready: null, lat: [], wlat: [], codes: {}, fallback: 0 });
  return buckets.get(s);
};

async function timed(fn) {
  const t = performance.now();
  try {
    const r = await fn();
    return { status: r.status, ms: performance.now() - t, fallback: r.fallback };
  } catch {
    return { status: 0, ms: performance.now() - t }; // connection refused / reset
  }
}

async function read() {
  const r = await timed(() => fetch(`${API}/v1/public/pages/${a.handle}`, { signal: AbortSignal.timeout(5000) }));
  const b = bucket(sec());
  r.status === 200 || r.status === 304 ? b.read_ok++ : b.read_err++;
  b.lat.push(r.ms);
}

async function write() {
  const key = randomUUID();
  const r = await timed(() =>
    fetch(`${API}/v1/public/checkout`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'idempotency-key': key },
      body: JSON.stringify({
        product_id: product.id,
        quantity: 1,
        payment_method: a.payment,
        buyer: { name: 'Chaos Probe', phone: '+77000000000' },
        utm_source: 'chaos',
      }),
      signal: AbortSignal.timeout(WRITE_TIMEOUT),
    }).then(async (res) => {
      if (res.status === 409) res.fallback = JSON.stringify(await res.json()).includes('kaspi');
      return res;
    }),
  );
  const b = bucket(sec());
  b.wlat.push(r.ms);
  if (r.fallback) b.fallback++;
  b.codes[r.status] = (b.codes[r.status] ?? 0) + 1;
  r.status === 201 ? b.write_ok++ : b.write_err++;
  keys.push({ idempotency_key: key, at: sec(), status: r.status }); // failed keys too: a timed-out write may still commit
}

async function ready() {
  const r = await timed(() => fetch(`${API}/readyz`, { signal: AbortSignal.timeout(2000) }));
  bucket(sec()).ready = r.status;
}

const inflight = new Set();
const fire = (p) => {
  inflight.add(p);
  p.finally(() => inflight.delete(p));
};
let i = 0;
const timer = setInterval(() => {
  i++;
  fire(i % 5 === 0 ? write() : read()); // 80% reads, 20% writes
  if (i % RPS === 0) fire(ready());
}, 1000 / RPS);

await new Promise((r) => setTimeout(r, SECONDS * 1000));
clearInterval(timer);
await Promise.allSettled([...inflight]);

const timeline = [...buckets.entries()]
  .sort(([x], [y]) => x - y)
  .map(([s, b]) => {
    const lat = b.lat.sort((x, y) => x - y);
    const wlat = b.wlat.sort((x, y) => x - y);
    return {
      s,
      read_ok: b.read_ok,
      read_err: b.read_err,
      write_ok: b.write_ok,
      write_err: b.write_err,
      write_codes: b.codes,
      ready: b.ready,
      p95_ms: lat.length ? Math.round(lat[Math.floor(lat.length * 0.95)] ?? lat.at(-1)) : null,
      write_fallback_kaspi: b.fallback,
      write_max_ms: wlat.length ? Math.round(wlat.at(-1)) : null,
    };
  });
writeFileSync(a.out, JSON.stringify({ api: API, rps: RPS, seconds: SECONDS, product_id: product.id, timeline, keys }, null, 1));
const tot = timeline.reduce((acc, t) => ({ ok: acc.ok + t.read_ok + t.write_ok, err: acc.err + t.read_err + t.write_err }), { ok: 0, err: 0 });
const codes = {};
for (const k of keys) codes[k.status] = (codes[k.status] ?? 0) + 1;
console.log(JSON.stringify({ out: a.out, ...tot, writes: keys.length, write_status: codes }));
