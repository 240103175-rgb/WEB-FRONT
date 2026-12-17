// Persona 2 (25%): Creator (mutator) — Telegram Login auth, edit links/page (triggers Redis cache invalidation),
// and view dashboard analytics.
import http from 'k6/http';
import { check, group } from 'k6';
import { signTelegramLogin } from '../lib/crypto.js';
import { isoDateOffset, traceparentHeader } from '../lib/data.js';
import { analyticsDuration, trackResponseClass } from '../lib/metrics.js';

const tokenCache = new Map();

export function ensureCreatorToken(cfg, tgIdOffset = 1000) {
  const idx = ((__VU - 1) % cfg.seedPages) + 1;
  const tgId = tgIdOffset + idx;
  const cached = tokenCache.get(tgId);
  if (cached) return cached;

  const signed = signTelegramLogin(
    {
      id: tgId,
      username: `loadtest_${String(idx).padStart(4, '0')}`,
      first_name: 'Seller',
      auth_date: Math.floor(Date.now() / 1000),
    },
    cfg.telegramBotToken,
  );
  const res = http.post(`${cfg.apiUrl}/v1/auth/telegram`, JSON.stringify(signed), {
    headers: { 'Content-Type': 'application/json', traceparent: traceparentHeader() },
    tags: { endpoint: 'auth_telegram', persona: 'creator' },
  });
  trackResponseClass(res);
  if (res.status !== 200) return null;
  const token = res.json().access_token;
  tokenCache.set(tgId, token);
  return token;
}

export function runCreator(cfg) {
  const token = ensureCreatorToken(cfg);
  if (!token) return;

  const traceparent = traceparentHeader();
  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    traceparent,
  };

  group('creator:dashboard_read', () => {
    const pageRes = http.get(`${cfg.apiUrl}/v1/me/page`, {
      headers,
      tags: { endpoint: 'me_page', persona: 'creator' },
    });
    trackResponseClass(pageRes);
    check(pageRes, { 'me/page 200': (r) => r.status === 200 });

    const linksRes = http.get(`${cfg.apiUrl}/v1/me/links`, {
      headers,
      tags: { endpoint: 'me_links', persona: 'creator' },
    });
    trackResponseClass(linksRes);
    check(linksRes, { 'me/links 200': (r) => r.status === 200 });
  });

  // Mutate a temporary link and delete it to exercise DB write + Redis version invalidation cleanly.
  group('creator:mutate_link', () => {
    const createRes = http.post(
      `${cfg.apiUrl}/v1/me/links`,
      JSON.stringify({
        title: `Promo ${__VU}-${__ITER}`,
        url: `https://silteme.kz/promo/${__VU}`,
        enabled: true,
      }),
      { headers, tags: { endpoint: 'me_links_create', persona: 'creator' } },
    );
    trackResponseClass(createRes);
    if (check(createRes, { 'link created 201': (r) => r.status === 201 })) {
      const linkId = createRes.json().id;
      const delRes = http.del(`${cfg.apiUrl}/v1/me/links/${linkId}`, null, {
        headers,
        tags: { endpoint: 'me_links_delete', persona: 'creator' },
      });
      trackResponseClass(delRes);
      check(delRes, { 'link deleted 204': (r) => r.status === 204 });
    }
  });

  group('creator:analytics', () => {
    const from = isoDateOffset(-7);
    const to = isoDateOffset(0);
    const res = http.get(`${cfg.apiUrl}/v1/me/analytics/summary?from=${from}&to=${to}`, {
      headers,
      tags: { endpoint: 'analytics_summary', persona: 'creator' },
    });
    analyticsDuration.add(res.timings.duration);
    trackResponseClass(res);
    check(res, { 'analytics 200': (r) => r.status === 200 });
  });
}
