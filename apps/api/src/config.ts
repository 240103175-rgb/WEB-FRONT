import { z } from 'zod';

const Env = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  APP_URL: z.string().url().default('http://localhost:3000'),
  API_URL: z.string().url().default('http://localhost:4000'),
  CORS_EXTRA_ORIGINS: z.string().default(''),
  DATABASE_URL: z.string().default('pglite://.data/pg'),
  REDIS_URL: z.string().optional(),
  JWT_SECRET: z.string().min(16).default('dev-only-secret-change-me-please'),
  PII_ENC_KEY: z
    .string()
    .default('ZGV2LW9ubHktMzItYnl0ZS1rZXktY2hhbmdlLW1lISE=') // dev-only 32-byte key, base64
    .describe('base64 32-byte AES-256-GCM key'),
  STRIPE_SECRET_KEY: z.string().default('sk_test_mock'),
  STRIPE_WEBHOOK_SECRET: z.string().default('whsec_mock_secret'),
  // Overridable for stripe-mock / fault-injection drills (infra/drills/fake-stripe.mjs).
  STRIPE_API_BASE: z.string().url().default('https://api.stripe.com'),
  TELEGRAM_BOT_TOKEN: z.string().default('000000:mock'),
  TELEGRAM_WEBHOOK_SECRET: z.string().default('dev-telegram-secret'),
  RESEND_API_KEY: z.string().default('re_mock'),
  EMAIL_FROM: z.string().default('Silteme <no-reply@silteme.kz>'),
  GEMINI_API_KEY: z.string().default('mock'),
  GEMINI_MODEL: z.string().default('gemini-3.1-flash-lite'),
  // Object storage (S3 or S3-compatible). Without S3_BUCKET the local-disk mock is used.
  S3_BUCKET: z.string().optional(),
  S3_REGION: z.string().default('eu-central-1'),
  S3_ENDPOINT: z.string().url().optional(),
  S3_ACCESS_KEY_ID: z.string().default(''),
  S3_SECRET_ACCESS_KEY: z.string().default(''),
  S3_PUBLIC_BASE_URL: z.string().url().optional(),
  UPLOAD_DIR: z.string().default('.data/uploads'),
  EXTERNAL_APIS_MODE: z.enum(['live', 'mock']).default('mock'),
  WEB_REVALIDATE_URL: z.string().optional(),
  WEB_REVALIDATE_SECRET: z.string().default('dev-revalidate-secret'),
  RATE_LIMIT_PUBLIC_PER_MIN: z.coerce.number().default(120),
  RATE_LIMIT_CHECKOUT_PER_MIN: z.coerce.number().default(20),
  LOG_LEVEL: z.string().default('info'),
});

export type Config = z.infer<typeof Env>;

export function loadConfig(overrides: Partial<Record<keyof Config, string | number>> = {}): Config {
  const cfg = Env.parse({ ...process.env, ...overrides });
  if (cfg.NODE_ENV === 'production') {
    for (const k of [
      'JWT_SECRET',
      'PII_ENC_KEY',
      'TELEGRAM_WEBHOOK_SECRET',
      'WEB_REVALIDATE_SECRET',
    ] as const) {
      if (/dev|mock|change-me/i.test(cfg[k]) || cfg[k] === Env.shape[k].parse(undefined)) {
        throw new Error(`${k} must be set to a real secret in production`);
      }
    }
  }
  return cfg;
}
