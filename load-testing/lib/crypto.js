// Valid Stripe webhook & Telegram Login Widget signatures using k6/crypto.
// Exact algorithm parity with apps/api/src/integrations/stripe.ts and telegram.ts.
import crypto from 'k6/crypto';

/** Matches apps/api/src/integrations/stripe.ts signStripePayload(). */
export function signStripePayload(rawBody, secret, nowSec = Math.floor(Date.now() / 1000)) {
  const sig = crypto.hmac('sha256', secret, `${nowSec}.${rawBody}`, 'hex');
  return `t=${nowSec},v1=${sig}`;
}

/** Matches apps/api/src/integrations/telegram.ts signTelegramLogin(). */
export function signTelegramLogin(data, botToken) {
  const dataCheck = Object.keys(data)
    .filter((k) => data[k] !== undefined && k !== 'ref' && k !== 'hash')
    .sort()
    .map((k) => `${k}=${data[k]}`)
    .join('\n');
  const secretKey = crypto.sha256(botToken, 'binary');
  const hash = crypto.hmac('sha256', secretKey, dataCheck, 'hex');
  return { ...data, hash };
}
