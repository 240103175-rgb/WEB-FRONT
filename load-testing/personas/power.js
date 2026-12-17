// Persona 3 (10%): Power User — multi-range analytics queries + cursor-paginated orders and leads.
import http from 'k6/http';
import { check, group } from 'k6';
import { ensureCreatorToken } from './creator.js';
import { isoDateOffset, traceparentHeader } from '../lib/data.js';
import { analyticsDuration, trackResponseClass } from '../lib/metrics.js';

export function runPowerUser(cfg) {
  const token = ensureCreatorToken(cfg);
  if (!token) return;

  const traceparent = traceparentHeader();
  const headers = { Authorization: `Bearer ${token}`, traceparent };

  group('power:analytics_ranges', () => {
    for (const days of [7, 30, 90]) {
      const from = isoDateOffset(-days);
      const to = isoDateOffset(0);
      const res = http.get(`${cfg.apiUrl}/v1/me/analytics/summary?from=${from}&to=${to}`, {
        headers,
        tags: { endpoint: 'analytics_summary', persona: 'power', window: `${days}d` },
      });
      analyticsDuration.add(res.timings.duration);
      trackResponseClass(res);
      check(res, { [`analytics ${days}d 200`]: (r) => r.status === 200 });
    }
  });

  group('power:orders_pagination', () => {
    let cursor = null;
    for (let page = 0; page < 3; page++) {
      const qs = cursor ? `?limit=20&cursor=${encodeURIComponent(cursor)}` : '?limit=20';
      const res = http.get(`${cfg.apiUrl}/v1/me/orders${qs}`, {
        headers,
        tags: { endpoint: 'me_orders', persona: 'power' },
      });
      trackResponseClass(res);
      if (!check(res, { 'orders page 200': (r) => r.status === 200 })) break;
      cursor = res.json().next_cursor;
      if (!cursor) break;
    }
  });

  group('power:leads_list', () => {
    const res = http.get(`${cfg.apiUrl}/v1/me/leads?limit=20`, {
      headers,
      tags: { endpoint: 'me_leads', persona: 'power' },
    });
    trackResponseClass(res);
    check(res, { 'leads 200': (r) => r.status === 200 });
  });
}
