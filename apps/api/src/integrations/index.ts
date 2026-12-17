import type { Config } from '../config.js';
import { LiveGemini, MockGemini, type AiGateway } from './gemini.js';
import { LiveResend, MockResend, type EmailGateway } from './resend.js';
import { MockStorage, S3Storage, type StorageGateway } from './storage.js';
import { LiveStripe, MockStripe, type StripeGateway } from './stripe.js';
import { LiveTelegram, MockTelegram, type TelegramGateway } from './telegram.js';

export interface Integrations {
  stripe: StripeGateway;
  telegram: TelegramGateway;
  email: EmailGateway;
  ai: AiGateway;
  storage: StorageGateway;
}

/** EXTERNAL_APIS_MODE=mock swaps all providers for deterministic fakes (CI, load tests, chaos drills). */
export function createIntegrations(cfg: Config): Integrations {
  if (cfg.EXTERNAL_APIS_MODE === 'mock') {
    return {
      stripe: new MockStripe(cfg.APP_URL),
      telegram: new MockTelegram(),
      email: new MockResend(),
      ai: new MockGemini(),
      storage: createStorage(cfg),
    };
  }
  return {
    stripe: new LiveStripe(cfg.STRIPE_SECRET_KEY, cfg.STRIPE_API_BASE),
    telegram: new LiveTelegram(cfg.TELEGRAM_BOT_TOKEN),
    email: new LiveResend(cfg.RESEND_API_KEY, cfg.EMAIL_FROM),
    ai: new LiveGemini(cfg.GEMINI_API_KEY, cfg.GEMINI_MODEL),
    storage: createStorage(cfg),
  };
}

function createStorage(cfg: Config): StorageGateway {
  if (cfg.EXTERNAL_APIS_MODE === 'mock' || !cfg.S3_BUCKET)
    return new MockStorage(cfg.API_URL, cfg.JWT_SECRET);
  return new S3Storage({
    bucket: cfg.S3_BUCKET,
    region: cfg.S3_REGION,
    endpoint: cfg.S3_ENDPOINT,
    accessKeyId: cfg.S3_ACCESS_KEY_ID,
    secretAccessKey: cfg.S3_SECRET_ACCESS_KEY,
    publicBaseUrl: cfg.S3_PUBLIC_BASE_URL,
  });
}
