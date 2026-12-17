// Stripe Checkout + webhook signature verification (no SDK: explicit, testable, same algorithm as stripe-node).
import { createHmac } from 'node:crypto';
import { safeEqual } from '../lib/crypto.js';
import { createPolicy, type Resilient } from '../lib/resilience.js';

export interface CheckoutSessionInput {
  orderId: string;
  title: string;
  unitAmountMinor: number;
  currency: string;
  quantity: number;
  successUrl: string;
  cancelUrl: string;
  idempotencyKey: string;
}

export interface StripeGateway {
  readonly policy: Resilient;
  createCheckoutSession(input: CheckoutSessionInput): Promise<{ id: string; url: string }>;
}

export function verifyStripeSignature(
  rawBody: string,
  header: string | undefined,
  secret: string,
  toleranceSec = 300,
  nowSec = Math.floor(Date.now() / 1000),
): boolean {
  if (!header) return false;
  const parts = Object.fromEntries(
    header.split(',').map((kv) => kv.split('=', 2) as [string, string]),
  ) as Record<string, string>;
  const t = Number(parts.t);
  const sigs = header
    .split(',')
    .filter((kv) => kv.startsWith('v1='))
    .map((kv) => kv.slice(3));
  if (!t || !sigs.length || Math.abs(nowSec - t) > toleranceSec) return false;
  const expected = createHmac('sha256', secret).update(`${t}.${rawBody}`).digest('hex');
  return sigs.some((s) => safeEqual(s, expected));
}

/** Used by tests, load tests (async persona) and local tooling to produce valid signed payloads. */
export function signStripePayload(
  rawBody: string,
  secret: string,
  t = Math.floor(Date.now() / 1000),
): string {
  return `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${rawBody}`).digest('hex')}`;
}

export class LiveStripe implements StripeGateway {
  // A buyer is waiting on this call. Game day #2 (postmortem-02): with 5 s × 4 attempts a black-holed Stripe
  // held buyers for 20.6 s before the Kaspi fallback and tripled the calls sent to the sick provider.
  // Session create is fast (p99 well under 2 s): 2.5 s × 2 attempts caps the wait near 5 s, and the breaker
  // opens after 3 failed checkouts instead of 5.
  readonly policy = createPolicy('stripe', { timeoutMs: 2500, retries: 1, breakerThreshold: 3 });
  constructor(
    private readonly secretKey: string,
    private readonly apiBase = 'https://api.stripe.com',
  ) {}
  async createCheckoutSession(i: CheckoutSessionInput) {
    const form = new URLSearchParams({
      mode: 'payment',
      success_url: i.successUrl,
      cancel_url: i.cancelUrl,
      client_reference_id: i.orderId,
      'metadata[order_id]': i.orderId,
      'line_items[0][quantity]': String(i.quantity),
      'line_items[0][price_data][currency]': i.currency.toLowerCase(),
      'line_items[0][price_data][unit_amount]': String(i.unitAmountMinor),
      'line_items[0][price_data][product_data][name]': i.title,
      expires_at: String(Math.floor(Date.now() / 1000) + 31 * 60),
    });
    return this.policy.execute(async (signal) => {
      const res = await fetch(`${this.apiBase}/v1/checkout/sessions`, {
        method: 'POST',
        signal,
        headers: {
          Authorization: `Bearer ${this.secretKey}`,
          'Content-Type': 'application/x-www-form-urlencoded',
          'Idempotency-Key': i.idempotencyKey, // safe to retry: Stripe dedupes
        },
        body: form,
      });
      if (!res.ok) throw new Error(`stripe ${res.status}`);
      const json = (await res.json()) as { id: string; url: string };
      return { id: json.id, url: json.url };
    });
  }
}

export class MockStripe implements StripeGateway {
  readonly policy = createPolicy('stripe-mock', { timeoutMs: 1000, retries: 2, breakerThreshold: 3 });
  down = false;
  calls = 0;
  constructor(private readonly appUrl: string) {}
  async createCheckoutSession(i: CheckoutSessionInput) {
    return this.policy.execute(async () => {
      this.calls++;
      if (this.down) throw new Error('stripe 503 (mock outage)');
      return { id: `cs_mock_${i.orderId}`, url: `${this.appUrl}/o/${i.orderId}?mock_checkout=1` };
    });
  }
}
