// Persona 4 (5%): Async Heavy — signed Stripe webhook replay (fresh + duplicate idempotency),
// Telegram webhook secret-verified updates, and lead capture triggering mocked Resend delivery.
import http from 'k6/http';
import { check, group } from 'k6';
import { signStripePayload } from '../lib/crypto.js';
import { idempotencyKey, pickHandle, pickUtm, randomName, traceparentHeader } from '../lib/data.js';
import { trackResponseClass, webhookDuplicates, webhookDuration } from '../lib/metrics.js';

export function runAsyncHeavy(cfg) {
  const vu = __VU;
  const iter = __ITER;
  const traceparent = traceparentHeader();
  const handle = pickHandle(cfg.seedPages, vu, iter);

  // 1) Signed Stripe webhook (send once, then replay the same event id on every 4th iter to stress idempotency)
  group('async:stripe_webhook', () => {
    const evtId = `evt_load_${vu}_${iter}`;
    const rawBody = JSON.stringify({
      id: evtId,
      type: 'checkout.session.completed',
      data: { object: { id: `cs_load_${vu}_${iter}`, metadata: {} } },
    });
    const sig = signStripePayload(rawBody, cfg.stripeWebhookSecret);
    const res = http.post(`${cfg.apiUrl}/v1/webhooks/stripe`, rawBody, {
      headers: { 'Content-Type': 'application/json', 'stripe-signature': sig, traceparent },
      tags: { endpoint: 'webhook_stripe', persona: 'async' },
    });
    webhookDuration.add(res.timings.duration);
    trackResponseClass(res);
    check(res, { 'stripe webhook 200': (r) => r.status === 200 });

    if (iter % 4 === 0) {
      const dupRes = http.post(`${cfg.apiUrl}/v1/webhooks/stripe`, rawBody, {
        headers: { 'Content-Type': 'application/json', 'stripe-signature': sig, traceparent },
        tags: { endpoint: 'webhook_stripe_dup', persona: 'async' },
      });
      trackResponseClass(dupRes);
      if (dupRes.status === 200 && dupRes.json().duplicate === true) {
        webhookDuplicates.add(1);
      }
      check(dupRes, { 'stripe duplicate deduped': (r) => r.status === 200 && r.json().duplicate === true });
    }
  });

  // 2) Telegram webhook with verified secret token
  group('async:telegram_webhook', () => {
    const res = http.post(
      `${cfg.apiUrl}/v1/webhooks/telegram`,
      JSON.stringify({ update_id: vu * 100000 + iter }),
      {
        headers: {
          'Content-Type': 'application/json',
          'x-telegram-bot-api-secret-token': cfg.telegramWebhookSecret,
          traceparent,
        },
        tags: { endpoint: 'webhook_telegram', persona: 'async' },
      },
    );
    trackResponseClass(res);
    check(res, { 'telegram webhook 200': (r) => r.status === 200 });
  });

  // 3) Lead capture -> enqueues Resend lead magnet (mocked)
  group('async:lead_capture', () => {
    const res = http.post(
      `${cfg.apiUrl}/v1/public/pages/${handle}/leads`,
      JSON.stringify({
        email: `lead_${vu}_${iter}@loadtest.silteme.kz`,
        name: randomName(vu, iter),
        consent: true,
        utm_source: pickUtm(vu, iter),
      }),
      {
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey('lead', vu, iter),
          traceparent,
        },
        tags: { endpoint: 'leads_capture', persona: 'async' },
      },
    );
    trackResponseClass(res);
    check(res, { 'lead captured 201 or 429': (r) => r.status === 201 || r.status === 429 });
  });
}
