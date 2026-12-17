// Persona 1 (60%): Visitor / Buyer — opens public storefront, sends view/click beacons,
// and 15% of visitors initiate checkout (Kaspi or mocked Stripe) and check order status.
import http from 'k6/http';
import { check, group, sleep } from 'k6';
import {
  idempotencyKey,
  isoDateOffset,
  pickHandle,
  pickUtm,
  randomName,
  randomPhone,
  traceparentHeader,
} from '../lib/data.js';
import {
  checkoutConflicts409,
  checkoutDuration,
  publicPageDuration,
  trackResponseClass,
} from '../lib/metrics.js';

export function runVisitor(cfg) {
  const vu = __VU;
  const iter = __ITER;
  const handle = pickHandle(cfg.seedPages, vu, iter);
  const utm = pickUtm(vu, iter);
  const traceparent = traceparentHeader();
  const baseHeaders = { 'Content-Type': 'application/json', traceparent };

  let pageData = null;

  group('visitor:public_page', () => {
    const res = http.get(`${cfg.apiUrl}/v1/public/pages/${handle}`, {
      headers: { traceparent },
      tags: { endpoint: 'public_page', persona: 'visitor' },
    });
    publicPageDuration.add(res.timings.duration);
    trackResponseClass(res);
    const ok = check(res, { 'public page 200': (r) => r.status === 200 });
    if (ok) {
      try {
        pageData = res.json();
      } catch {
        pageData = null;
      }
    }
  });

  if (!pageData) return;

  group('visitor:beacons', () => {
    const sessionId = `sess-${vu}-${iter}`;
    const viewRes = http.post(
      `${cfg.apiUrl}/v1/public/pages/${handle}/events`,
      JSON.stringify({ kind: 'view', session_id: sessionId, utm: { source: utm } }),
      { headers: baseHeaders, tags: { endpoint: 'events', persona: 'visitor' } },
    );
    trackResponseClass(viewRes);
    check(viewRes, { 'view beacon 202': (r) => r.status === 202 });

    const firstProd = pageData.products && pageData.products[0];
    if (firstProd) {
      const clickRes = http.post(
        `${cfg.apiUrl}/v1/public/pages/${handle}/events`,
        JSON.stringify({
          kind: 'product_click',
          target_id: firstProd.id,
          session_id: sessionId,
          utm: { source: utm },
        }),
        { headers: baseHeaders, tags: { endpoint: 'events', persona: 'visitor' } },
      );
      trackResponseClass(clickRes);
    }
  });

  // Consultations: 10% check available slots
  const consult = (pageData.products || []).find((p) => p.type === 'consultation');
  if (consult && (vu + iter) % 10 === 0) {
    group('visitor:slots', () => {
      const from = isoDateOffset(1);
      const to = isoDateOffset(7);
      const slotsRes = http.get(
        `${cfg.apiUrl}/v1/public/products/${consult.id}/slots?from=${from}&to=${to}`,
        { headers: { traceparent }, tags: { endpoint: 'slots', persona: 'visitor' } },
      );
      trackResponseClass(slotsRes);
      check(slotsRes, { 'slots 200': (r) => r.status === 200 });
    });
  }

  // 15% of visitors start checkout (deterministic hash for steady ratio across VUs)
  const shouldCheckout = (vu * 17 + iter * 13) % 100 < 15;
  const sellable = (pageData.products || []).find((p) => p.type !== 'consultation' && p.in_stock);
  if (!shouldCheckout || !sellable) {
    sleep(0.2);
    return;
  }

  group('visitor:checkout', () => {
    const method = iter % 3 === 0 && sellable.payment_methods.includes('stripe') ? 'stripe' : 'kaspi';
    const key = idempotencyKey('chk', vu, iter);
    const res = http.post(
      `${cfg.apiUrl}/v1/public/checkout`,
      JSON.stringify({
        product_id: sellable.id,
        quantity: 1,
        payment_method: method,
        buyer: {
          name: randomName(vu, iter),
          phone: randomPhone(vu, iter),
          email: `buyer${vu}_${iter}@loadtest.silteme.kz`,
        },
        utm_source: utm,
      }),
      {
        headers: { ...baseHeaders, 'Idempotency-Key': key },
        tags: { endpoint: 'checkout', persona: 'visitor', payment_method: method },
      },
    );
    checkoutDuration.add(res.timings.duration);
    trackResponseClass(res);
    if (res.status === 409) {
      // Expected contention / stock / slot conflict — tracked separately from 5xx errors.
      checkoutConflicts409.add(1);
      return;
    }
    const created = check(res, { 'checkout 201': (r) => r.status === 201 });
    if (created) {
      const body = res.json();
      const statusRes = http.get(
        `${cfg.apiUrl}/v1/public/orders/${body.order_id}?token=${encodeURIComponent(body.access_token)}`,
        { headers: { traceparent }, tags: { endpoint: 'order_status', persona: 'visitor' } },
      );
      trackResponseClass(statusRes);
      check(statusRes, { 'order status 200': (r) => r.status === 200 });
    }
  });
}
