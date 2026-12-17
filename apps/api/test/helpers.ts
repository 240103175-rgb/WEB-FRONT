import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { createRuntime, type Runtime } from '../src/bootstrap.js';
import { loadConfig } from '../src/config.js';
import { runJob } from '../src/jobs/handlers.js';
import { signTelegramLogin } from '../src/integrations/telegram.js';
import type { InlineQueue } from '../src/lib/queue.js';
import type { MockStripe } from '../src/integrations/stripe.js';
import type { MockTelegram } from '../src/integrations/telegram.js';
import type { MockResend } from '../src/integrations/resend.js';

export interface TestEnv {
  rt: Runtime;
  app: FastifyInstance;
  stripe: MockStripe;
  telegram: MockTelegram;
  email: MockResend;
  drain(): Promise<void>;
  close(): Promise<void>;
}

export async function createTestEnv(overrides: Record<string, string | number> = {}): Promise<TestEnv> {
  const cfg = loadConfig({
    NODE_ENV: 'test',
    DATABASE_URL: 'pglite://memory',
    EXTERNAL_APIS_MODE: 'mock',
    RATE_LIMIT_CHECKOUT_PER_MIN: 10_000,
    ...overrides,
  });
  const rt = await createRuntime({ ...cfg, REDIS_URL: undefined }, { migrate: true });
  const app = await buildApp(rt.ctx);
  const queue = rt.ctx.queue as InlineQueue;
  return {
    rt,
    app,
    stripe: rt.ctx.integrations.stripe as MockStripe,
    telegram: rt.ctx.integrations.telegram as MockTelegram,
    email: rt.ctx.integrations.email as MockResend,
    drain: () => queue.drain((n, d) => runJob(rt.ctx, n, d)),
    close: async () => {
      await app.close();
      await rt.close();
    },
  };
}

let tgSeq = 5000;

/** Sign in as a new seller via a correctly signed Telegram Login payload; returns bearer token. */
export async function signup(env: TestEnv, username = `seller${tgSeq}`) {
  const id = tgSeq++;
  const payload = signTelegramLogin(
    { id, username, first_name: 'Aru', auth_date: Math.floor(Date.now() / 1000) },
    env.rt.ctx.cfg.TELEGRAM_BOT_TOKEN,
  );
  const res = await env.app.inject({ method: 'POST', url: '/v1/auth/telegram', payload });
  if (res.statusCode !== 200) throw new Error(`signup failed ${res.body}`);
  const token = res.json().access_token as string;
  const auth = { authorization: `Bearer ${token}` };
  // Link the bot chat (seller pressed /start) so notifications can be delivered.
  await env.app.inject({
    method: 'POST',
    url: '/v1/webhooks/telegram',
    headers: { 'x-telegram-bot-api-secret-token': env.rt.ctx.cfg.TELEGRAM_WEBHOOK_SECRET },
    payload: { message: { chat: { id: id * 10 }, from: { id }, text: '/start' } },
  });
  return { token, auth, telegramId: id, chatId: id * 10 };
}

/** A published page with Kaspi enabled and one product of the requested type. */
export async function sellerWithProduct(
  env: TestEnv,
  product: Record<string, unknown> = {},
  handle = `shop${tgSeq}`,
) {
  const s = await signup(env);
  await env.app.inject({
    method: 'PATCH',
    url: '/v1/me/page',
    headers: s.auth,
    payload: {
      handle,
      title: 'Aru Shop',
      published: true,
      kaspi: { enabled: true, pay_link: 'https://kaspi.kz/pay/x' },
    },
  });
  const res = await env.app.inject({
    method: 'POST',
    url: '/v1/me/products',
    headers: s.auth,
    payload: {
      type: 'physical',
      title: 'Лаванда сабыны',
      price: { amount_minor: 249000, currency: 'KZT' },
      payment_methods: ['kaspi', 'stripe'],
      ...product,
    },
  });
  if (res.statusCode !== 201) throw new Error(`product failed ${res.body}`);
  return { ...s, handle, productId: res.json().id as string };
}

export const buyer = { name: 'Dana', phone: '+77011234567', email: 'dana@example.com' };

export function checkoutReq(productId: string, key: string, extra: Record<string, unknown> = {}) {
  return {
    method: 'POST' as const,
    url: '/v1/public/checkout',
    headers: { 'idempotency-key': key },
    payload: { product_id: productId, quantity: 1, payment_method: 'kaspi', buyer, ...extra },
  };
}
