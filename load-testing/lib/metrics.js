// Shared custom k6 metrics for SLO evaluation and bottleneck classification (#32).
import { Counter, Rate, Trend } from 'k6/metrics';

export const publicPageDuration = new Trend('silteme_public_page_duration', true);
export const checkoutDuration = new Trend('silteme_checkout_duration', true);
export const analyticsDuration = new Trend('silteme_analytics_duration', true);
export const webhookDuration = new Trend('silteme_webhook_duration', true);

export const checkoutConflicts409 = new Counter('silteme_checkout_conflicts_409');
export const rateLimited429 = new Counter('silteme_rate_limited_429');
export const webhookDuplicates = new Counter('silteme_webhook_duplicates');
export const personaErrors5xx = new Rate('silteme_server_errors_5xx');

export function trackResponseClass(res) {
  if (res.status === 429) rateLimited429.add(1);
  personaErrors5xx.add(res.status >= 500 || res.status === 0);
}
