// Contract tests: every response the API returns in these flows must validate against docs/specs/openapi.yaml.
// Together with the client drift gate (pnpm check:drift) this keeps backend, spec and frontend in lockstep.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020Module from 'ajv/dist/2020.js';
import addFormatsModule from 'ajv-formats';
import type { LightMyRequestResponse } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { signStripePayload } from '../../src/integrations/stripe.js';
import { checkoutReq, createTestEnv, sellerWithProduct, type TestEnv } from '../helpers.js';

const here = path.dirname(fileURLToPath(import.meta.url));
type Spec = {
  paths: Record<string, Record<string, { responses: Record<string, unknown> }>>;
  components: Record<string, Record<string, unknown>>;
};
const spec = parse(readFileSync(path.resolve(here, '../../../../docs/specs/openapi.yaml'), 'utf8')) as Spec;

// CJS default-export interop under NodeNext.
const Ajv2020 = (Ajv2020Module as unknown as { default: typeof Ajv2020Module.default }).default;
const addFormats = (addFormatsModule as unknown as { default: typeof addFormatsModule.default }).default;
const ajv = new Ajv2020({ strict: false, allErrors: true });
addFormats(ajv);
ajv.addSchema(spec as object, 'openapi.json');

const esc = (s: string) => s.replace(/~/g, '~0').replace(/\//g, '~1');
const covered = new Set<string>();

function validate(method: string, template: string, res: LightMyRequestResponse) {
  const op = spec.paths[template]?.[method.toLowerCase()];
  expect(op, `${method} ${template} missing from spec`).toBeDefined();
  const status = String(res.statusCode);
  let response = op!.responses[status] as { $ref?: string; content?: Record<string, unknown> } | undefined;
  expect(response, `${method} ${template} → ${status} not documented`).toBeDefined();
  covered.add(`${method} ${template} ${status}`);
  let pointer = `openapi.json#/paths/${esc(template)}/${method.toLowerCase()}/responses/${status}`;
  if (response!.$ref) {
    const name = response!.$ref.split('/').pop()!;
    response = spec.components.responses![name] as typeof response;
    pointer = `openapi.json#/components/responses/${name}`;
  }
  const ct = Object.keys(response!.content ?? {})[0];
  if (!ct || res.statusCode === 204) return;
  expect(res.headers['content-type']).toContain(ct);
  const validator = ajv.getSchema(`${pointer}/content/${esc(ct)}/schema`);
  expect(validator).toBeDefined();
  const ok = validator!(res.json());
  expect(ok, `${method} ${template} ${status}: ${ajv.errorsText(validator!.errors)}\n${res.body}`).toBe(true);
}

let env: TestEnv;
beforeAll(async () => {
  env = await createTestEnv();
});
afterAll(async () => {
  await env.close();
  console.warn(`contract: ${covered.size} (operation, status) pairs validated`);
});

describe('responses conform to openapi.yaml', () => {
  it('validator self-test: rejects a non-conforming body', () => {
    const v = ajv.getSchema('openapi.json#/components/schemas/PublicPage')!;
    expect(v({ handle: 'x' })).toBe(false);
    expect(v({ handle: 'abc', title: 't', links: [], products: [], show_badge: true })).toBe(true);
  });

  it('auth + creator endpoints', async () => {
    const s = await sellerWithProduct(env, {}, 'contract_shop');
    validate('GET', '/me', await env.app.inject({ method: 'GET', url: '/v1/me', headers: s.auth }));
    validate('GET', '/me', await env.app.inject({ method: 'GET', url: '/v1/me' }));
    validate('GET', '/me/page', await env.app.inject({ method: 'GET', url: '/v1/me/page', headers: s.auth }));
    validate(
      'PATCH',
      '/me/page',
      await env.app.inject({
        method: 'PATCH',
        url: '/v1/me/page',
        headers: s.auth,
        payload: { bio: 'Сәлем', theme: { preset: 'bazaar' } },
      }),
    );
    validate(
      'PATCH',
      '/me/page',
      await env.app.inject({
        method: 'PATCH',
        url: '/v1/me/page',
        headers: s.auth,
        payload: { bio: 'x'.repeat(400) },
      }),
    );
    const link = await env.app.inject({
      method: 'POST',
      url: '/v1/me/links',
      headers: s.auth,
      payload: { title: 'IG', url: 'https://instagram.com/x' },
    });
    validate('POST', '/me/links', link);
    validate(
      'GET',
      '/me/links',
      await env.app.inject({ method: 'GET', url: '/v1/me/links', headers: s.auth }),
    );
    validate(
      'PATCH',
      '/me/links/{linkId}',
      await env.app.inject({
        method: 'PATCH',
        url: `/v1/me/links/${link.json().id}`,
        headers: s.auth,
        payload: { title: 'Insta', url: 'https://instagram.com/y' },
      }),
    );
    validate(
      'PUT',
      '/me/links/order',
      await env.app.inject({
        method: 'PUT',
        url: '/v1/me/links/order',
        headers: s.auth,
        payload: { ids: [link.json().id] },
      }),
    );
    validate(
      'DELETE',
      '/me/links/{linkId}',
      await env.app.inject({ method: 'DELETE', url: `/v1/me/links/${link.json().id}`, headers: s.auth }),
    );
    validate(
      'GET',
      '/me/products',
      await env.app.inject({ method: 'GET', url: '/v1/me/products', headers: s.auth }),
    );
    validate(
      'POST',
      '/me/products',
      await env.app.inject({
        method: 'POST',
        url: '/v1/me/products',
        headers: s.auth,
        payload: { type: 'physical', title: '' },
      }),
    );
    validate(
      'PUT',
      '/me/products/order',
      await env.app.inject({
        method: 'PUT',
        url: '/v1/me/products/order',
        headers: s.auth,
        payload: { ids: [] },
      }),
    );
    for (const payload of [
      { kind: 'image', content_type: 'image/png', size: 1024 },
      { kind: 'file', content_type: 'application/pdf', size: 1024 },
      { kind: 'image', content_type: 'image/png', size: 50 * 1024 * 1024 },
    ])
      validate(
        'POST',
        '/me/uploads',
        await env.app.inject({ method: 'POST', url: '/v1/me/uploads', headers: s.auth, payload }),
      );
    validate(
      'GET',
      '/me/leads',
      await env.app.inject({ method: 'GET', url: '/v1/me/leads', headers: s.auth }),
    );
    const today = new Date().toISOString().slice(0, 10);
    validate(
      'GET',
      '/me/analytics/summary',
      await env.app.inject({
        method: 'GET',
        url: `/v1/me/analytics/summary?from=${today}&to=${today}`,
        headers: s.auth,
      }),
    );
    validate(
      'POST',
      '/me/ai/page-draft',
      await env.app.inject({
        method: 'POST',
        url: '/v1/me/ai/page-draft',
        headers: s.auth,
        payload: { source_text: 'Сабын 2490 тг, Алматы' },
      }),
    );
  });

  it('public + checkout + webhooks', async () => {
    const s = await sellerWithProduct(
      env,
      { type: 'consultation', title: 'C', duration_minutes: 30 },
      'contract_pub',
    );
    validate(
      'PUT',
      '/me/products/{productId}/availability',
      await env.app.inject({
        method: 'PUT',
        url: `/v1/me/products/${s.productId}/availability`,
        headers: s.auth,
        payload: {
          timezone: 'Asia/Almaty',
          weekly: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, start: '10:00', end: '12:00' })),
        },
      }),
    );
    validate(
      'GET',
      '/public/pages/{handle}',
      await env.app.inject({ method: 'GET', url: '/v1/public/pages/contract_pub' }),
    );
    validate(
      'GET',
      '/public/pages/{handle}',
      await env.app.inject({ method: 'GET', url: '/v1/public/pages/missing_page' }),
    );
    validate(
      'POST',
      '/public/pages/{handle}/events',
      await env.app.inject({
        method: 'POST',
        url: '/v1/public/pages/contract_pub/events',
        payload: { kind: 'view', session_id: 's1' },
      }),
    );
    validate(
      'POST',
      '/public/pages/{handle}/leads',
      await env.app.inject({
        method: 'POST',
        url: '/v1/public/pages/contract_pub/leads',
        headers: { 'idempotency-key': 'contract-lead1' },
        payload: { email: 'c@d.kz', consent: true },
      }),
    );
    validate(
      'POST',
      '/public/pages/{handle}/leads',
      await env.app.inject({
        method: 'POST',
        url: '/v1/public/pages/contract_pub/leads',
        headers: { 'idempotency-key': 'contract-lead2' },
        payload: { email: 'c@d.kz' },
      }),
    );
    const day = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
    const slotsRes = await env.app.inject({
      method: 'GET',
      url: `/v1/public/products/${s.productId}/slots?from=${day}&to=${day}`,
    });
    validate('GET', '/public/products/{productId}/slots', slotsRes);
    const slot = slotsRes.json().slots[0].start;
    const kaspi = await env.app.inject(checkoutReq(s.productId, 'contract-co-01', { slot_start: slot }));
    validate('POST', '/public/checkout', kaspi);
    validate(
      'POST',
      '/public/checkout',
      await env.app.inject(checkoutReq(s.productId, 'contract-co-02', { slot_start: slot })),
    );
    validate(
      'POST',
      '/public/checkout',
      await env.app.inject(
        checkoutReq(s.productId, 'contract-co-03', { buyer: { name: 'x', phone: '123' } }),
      ),
    );
    const stripe = await env.app.inject(
      checkoutReq(s.productId, 'contract-co-04', {
        payment_method: 'stripe',
        slot_start: slotsRes.json().slots[1].start,
      }),
    );
    validate('POST', '/public/checkout', stripe);
    const o = kaspi.json();
    validate(
      'GET',
      '/public/orders/{orderId}',
      await env.app.inject({ method: 'GET', url: `/v1/public/orders/${o.order_id}?token=${o.access_token}` }),
    );
    validate(
      'POST',
      '/public/orders/{orderId}/mark-paid',
      await env.app.inject({
        method: 'POST',
        url: `/v1/public/orders/${o.order_id}/mark-paid?token=${o.access_token}`,
      }),
    );
    validate(
      'GET',
      '/me/orders',
      await env.app.inject({ method: 'GET', url: '/v1/me/orders?limit=1', headers: s.auth }),
    );
    validate(
      'POST',
      '/me/orders/{orderId}/transition',
      await env.app.inject({
        method: 'POST',
        url: `/v1/me/orders/${o.order_id}/transition`,
        headers: { ...s.auth, 'idempotency-key': 'contract-tr-1' },
        payload: { action: 'confirm_payment' },
      }),
    );
    validate(
      'POST',
      '/me/orders/{orderId}/transition',
      await env.app.inject({
        method: 'POST',
        url: `/v1/me/orders/${o.order_id}/transition`,
        headers: { ...s.auth, 'idempotency-key': 'contract-tr-2' },
        payload: { action: 'confirm_payment' },
      }),
    );
    const body = JSON.stringify({
      id: 'evt_c1',
      type: 'checkout.session.completed',
      data: { object: { metadata: { order_id: stripe.json().order_id } } },
    });
    const hook = await env.app.inject({
      method: 'POST',
      url: '/v1/webhooks/stripe',
      headers: {
        'content-type': 'application/json',
        'stripe-signature': signStripePayload(body, env.rt.ctx.cfg.STRIPE_WEBHOOK_SECRET),
      },
      payload: body,
    });
    validate('POST', '/webhooks/stripe', hook);
    validate(
      'POST',
      '/webhooks/stripe',
      await env.app.inject({
        method: 'POST',
        url: '/v1/webhooks/stripe',
        headers: { 'content-type': 'application/json', 'stripe-signature': 't=1,v1=bad' },
        payload: body,
      }),
    );
    validate(
      'POST',
      '/webhooks/telegram',
      await env.app.inject({
        method: 'POST',
        url: '/v1/webhooks/telegram',
        headers: { 'x-telegram-bot-api-secret-token': 'bad' },
        payload: {},
      }),
    );
  });
});
