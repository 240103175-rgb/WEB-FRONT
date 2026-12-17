// Silteme Hybrid Load Testing Suite — k6 protocol + k6/browser Chromium (#32).
//
// Usage:
//   TIER=1K BASE_URL=https://dev.silteme.kz API_URL=https://api.dev.silteme.kz \
//     EXTERNAL_APIS_MODE=mock ENABLE_BROWSER=true \
//     k6 run --summary-export=load-testing/results/1K/summary.json load-testing/suite.js
//
// Configurable env vars:
//   TIER             1K | 5K | 10K | 25K | 50K | 75K | 100K  (default: 1K)
//   LOAD_PROFILE     origin (post-CDN) | full (pre-CDN stress) (default: origin)
//   RAMP             ramp-up duration (default: 30s)
//   HOLD             steady-state duration (default: 2m)
//   COOLDOWN         ramp-down duration (default: 15s)
//   ARRIVAL_RATE     override total iterations/sec
//   PERSONA_WEIGHTS  "visitor:60,creator:25,power:10,async:5"
//   BASE_URL         Next.js web URL (for k6/browser)
//   API_URL          Fastify API URL
//   ENABLE_BROWSER   true | false (default: false)
//   BROWSER_VUS      override Chromium VU count
//   EXTERNAL_APIS_MODE  must be "mock" (safety switch)

import { buildScenarios, loadSuiteConfig } from './lib/config.js';
import { runAsyncHeavy } from './personas/async-heavy.js';
import { runBrowserVitals } from './personas/browser.js';
import { runCreator } from './personas/creator.js';
import { runPowerUser } from './personas/power.js';
import { runVisitor } from './personas/visitor.js';

const cfg = loadSuiteConfig(__ENV);

export const options = {
  scenarios: buildScenarios(cfg),
  // Optional DNS override, e.g. HOSTS_JSON='{"api.example.kz":"1.2.3.4"}' to hit the origin load balancer directly
  // (bypasses the CDN so the test measures the cluster, and works before NS delegation).
  ...(__ENV.HOSTS_JSON ? { hosts: JSON.parse(__ENV.HOSTS_JSON) } : {}),
  thresholds: {
    // Overall server 5xx error rate must stay < 1% (409 conflicts tracked separately).
    silteme_server_errors_5xx: ['rate<0.01'],
    // Public storefront cached page p95 TTFB SLO < 150ms (PRD §7).
    silteme_public_page_duration: [`p(95)<${cfg.publicPageP95SloMs}`],
    // Overall API p95 latency SLO.
    http_req_duration: [`p(95)<${cfg.p95SloMs}`],
    // Checkout endpoint latency ceiling.
    silteme_checkout_duration: ['p(95)<800'],
    // Browser Web Vitals when hybrid Chromium VUs are enabled.
    ...(cfg.enableBrowser
      ? {
          browser_web_vital_lcp: ['p(75)<2500'],
          browser_web_vital_fcp: ['p(75)<1800'],
          browser_web_vital_inp: ['p(75)<200'],
        }
      : {}),
  },
  summaryTrendStats: ['avg', 'min', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
};

export function visitorFlow() {
  runVisitor(cfg);
}

export function creatorFlow() {
  runCreator(cfg);
}

export function powerFlow() {
  runPowerUser(cfg);
}

export function asyncHeavyFlow() {
  runAsyncHeavy(cfg);
}

export async function browserFlow() {
  await runBrowserVitals(cfg);
}

export function handleSummary(data) {
  const m = data.metrics || {};
  const rps = m.http_reqs?.values?.rate ?? 0;
  const avgS = (m.http_req_duration?.values?.avg ?? 0) / 1000;
  const p95 = m.http_req_duration?.values?.['p(95)'] ?? 0;
  const pageP95 = m.silteme_public_page_duration?.values?.['p(95)'] ?? 0;
  const err5xx = (m.silteme_server_errors_5xx?.values?.rate ?? 0) * 100;
  const conflicts409 = m.silteme_checkout_conflicts_409?.values?.count ?? 0;
  const rl429 = m.silteme_rate_limited_429?.values?.count ?? 0;
  const littlesL = rps * avgS;

  const lines = [
    '',
    `=== Silteme Load Summary — Tier ${cfg.tier.name} (${cfg.loadProfile}) ===`,
    `Target arrival: ${cfg.arrivalRate} iter/s | Achieved RPS: ${rps.toFixed(1)} | Little's Law L=λW: ${littlesL.toFixed(1)} in-flight`,
    `Latency p95: ${p95.toFixed(1)}ms (SLO ${cfg.p95SloMs}ms) | Public page p95: ${pageP95.toFixed(1)}ms (SLO ${cfg.publicPageP95SloMs}ms)`,
    `5xx error rate: ${err5xx.toFixed(2)}% | 409 slot conflicts (expected): ${conflicts409} | 429 rate-limited: ${rl429}`,
    '',
  ];
  return {
    stdout: lines.join('\n'),
  };
}
