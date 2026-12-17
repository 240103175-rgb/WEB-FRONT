import type { Config } from '../config.js';
import { LiveGemini, MockGemini, type AiGateway } from './gemini.js';
import { LiveResend, MockResend, type EmailGateway } from './resend.js';
import { LiveStripe, MockStripe, type StripeGateway } from './stripe.js';
import { LiveTelegram, MockTelegram, type TelegramGateway } from './telegram.js';

export interface Integrations {
  stripe: StripeGateway;
  telegram: TelegramGateway;
  email: EmailGateway;
  ai: AiGateway;
}

/** EXTERNAL_APIS_MODE=mock swaps all providers for deterministic fakes (CI, load tests, chaos drills). */
export function createIntegrations(cfg: Config): Integrations {
  if (cfg.EXTERNAL_APIS_MODE === 'mock') {
    return {
      stripe: new MockStripe(cfg.APP_URL),
      telegram: new MockTelegram(),
      email: new MockResend(),
      ai: new MockGemini(),
    };
  }
  return {
    stripe: new LiveStripe(cfg.STRIPE_SECRET_KEY),
    telegram: new LiveTelegram(cfg.TELEGRAM_BOT_TOKEN),
    email: new LiveResend(cfg.RESEND_API_KEY, cfg.EMAIL_FROM),
    ai: new LiveGemini(cfg.GEMINI_API_KEY, cfg.GEMINI_MODEL),
  };
}
