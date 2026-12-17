import { describe, expect, it } from 'vitest';
import { pricesInText, sanitizeDraft } from '../../src/integrations/gemini.js';
import { signStripePayload, verifyStripeSignature } from '../../src/integrations/stripe.js';
import { signTelegramLogin, verifyTelegramLogin } from '../../src/integrations/telegram.js';
import { createPolicy } from '../../src/lib/resilience.js';

describe('Stripe signature (AC-3.2)', () => {
  const body = JSON.stringify({ id: 'evt_1' });
  it('accepts a valid signature, rejects tampering and stale timestamps', () => {
    const h = signStripePayload(body, 'whsec_x');
    expect(verifyStripeSignature(body, h, 'whsec_x')).toBe(true);
    expect(verifyStripeSignature(body + ' ', h, 'whsec_x')).toBe(false);
    expect(verifyStripeSignature(body, h, 'whsec_other')).toBe(false);
    const old = signStripePayload(body, 'whsec_x', Math.floor(Date.now() / 1000) - 3600);
    expect(verifyStripeSignature(body, old, 'whsec_x')).toBe(false);
    expect(verifyStripeSignature(body, undefined, 'whsec_x')).toBe(false);
  });
});

describe('Telegram login widget hash', () => {
  it('verifies signed payloads and rejects forged ones', () => {
    const p = signTelegramLogin({ id: 1, auth_date: Math.floor(Date.now() / 1000), username: 'a' }, 'tok');
    expect(verifyTelegramLogin(p, 'tok')).toBe(true);
    expect(verifyTelegramLogin({ ...p, id: 2 }, 'tok')).toBe(false);
    expect(verifyTelegramLogin(p, 'other')).toBe(false);
  });
});

describe('AI draft guardrails (AC-7.1)', () => {
  it('extracts prices from seller text', () => {
    expect([...pricesInText('Сабын 2 490 тг, шам 5000₸')]).toEqual([2490, 5000]);
  });
  it('drops invented prices and truncates bios', () => {
    const d = sanitizeDraft(
      {
        bio: { kk: 'x'.repeat(400) },
        products: [{ title: { kk: 'a' }, description: { kk: 'b' }, suggested_price_kzt: 9999 }],
      },
      'Сабын 2490 тг',
      'm',
      1,
    );
    expect(d.bio.kk).toHaveLength(300);
    expect(d.products[0]!.suggested_price).toBeUndefined();
  });
});

describe('resilience policy', () => {
  it('retries transient failures then opens the breaker', async () => {
    const p = createPolicy('t', { retries: 2, breakerThreshold: 2, timeoutMs: 100 });
    let calls = 0;
    await expect(
      p.execute(async () => {
        calls++;
        throw new Error('boom');
      }),
    ).rejects.toThrow();
    expect(calls).toBe(3); // 1 + 2 retries = one breaker failure
    expect(p.isOpen()).toBe(false);
    await expect(
      p.execute(async () => {
        throw new Error('boom');
      }),
    ).rejects.toThrow();
    expect(p.isOpen()).toBe(true); // 2 consecutive failed calls → open
    await expect(p.execute(async () => 1)).rejects.toThrow(); // fails fast while open
  });
  it('times out slow calls', async () => {
    const p = createPolicy('slow', { retries: 0, timeoutMs: 50 });
    await expect(
      p.execute(
        (signal) =>
          new Promise((r, j) => {
            const t = setTimeout(r, 1000);
            signal.addEventListener('abort', () => {
              clearTimeout(t);
              j(new Error('aborted'));
            });
          }),
      ),
    ).rejects.toThrow();
  });
});
