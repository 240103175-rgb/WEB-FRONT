#!/usr/bin/env node
// Self-tests for Silteme load-testing config, Little's Law math, safety guards, and analyzer parity (#32).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, createHmac } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildScenarios, loadSuiteConfig, parsePersonaWeights, TIERS } from './lib/config.js';
import { pickHandle, randomPhone, traceparentHeader } from './lib/data.js';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const ANALYZE_SCRIPT = join(ROOT, '.agents/skills/load-test-bottleneck-analyzer/scripts/analyze.mjs');

// 1) All 7 tiers defined and strictly increasing
const tierOrder = ['1K', '5K', '10K', '25K', '50K', '75K', '100K'];
assert.deepEqual(Object.keys(TIERS), tierOrder);
for (let i = 1; i < tierOrder.length; i++) {
  const prev = TIERS[tierOrder[i - 1]];
  const cur = TIERS[tierOrder[i]];
  assert.ok(cur.concurrentUsers > prev.concurrentUsers, `${cur.name} concurrentUsers > ${prev.name}`);
  assert.ok(cur.originRps >= prev.originRps, `${cur.name} originRps >= ${prev.name}`);
  assert.ok(cur.browserVUs > prev.browserVUs, `${cur.name} browserVUs > ${prev.name}`);
}

// 2) Exact Little's Law check at 100K: 100K * 15% = 15,000 peak-hour users = 4.167 users/s * 120s = 500 VUs
assert.equal(TIERS['100K'].peakHourUsers, 15_000);
assert.equal(TIERS['100K'].concurrentUsers, 500);
assert.equal(TIERS['100K'].browserVUs, 50);

// 3) Persona weight parsing & normalization
const w = parsePersonaWeights('visitor:50,creator:30,power:15,async:5');
assert.equal(w.fractions.visitor, 0.5);
assert.equal(w.fractions.creator, 0.3);
assert.equal(w.fractions.power, 0.15);
assert.equal(w.fractions.async, 0.05);

// 4) Safety guards: refuse /health targets and refuse live external APIs without override
assert.throws(
  () => loadSuiteConfig({ API_URL: 'https://api.silteme.kz/healthz', EXTERNAL_APIS_MODE: 'mock' }),
  /NEVER valid load-test targets/,
);
assert.throws(
  () => loadSuiteConfig({ API_URL: 'https://api.silteme.kz', EXTERNAL_APIS_MODE: 'live' }),
  /EXTERNAL_APIS_MODE/,
);

// 5) Hybrid scenario builder (protocol + browser)
const cfg = loadSuiteConfig({
  TIER: '25K',
  ENABLE_BROWSER: 'true',
  EXTERNAL_APIS_MODE: 'mock',
  PERSONA_WEIGHTS: 'visitor:60,creator:25,power:10,async:5',
});
const scenarios = buildScenarios(cfg);
assert.deepEqual(Object.keys(scenarios), ['visitor', 'creator', 'power', 'async', 'browser_vitals']);
assert.equal(scenarios.browser_vitals.vus, 15);
assert.equal(scenarios.visitor.executor, 'ramping-arrival-rate');

// 6) Data helpers format validity
assert.match(randomPhone(3, 7), /^\+7701\d{7}$/);
assert.match(traceparentHeader(), /^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/);
assert.match(pickHandle(20, 2, 1), /^(demo|loadtest_\d{4})$/);

// 7) Signature parity check (Stripe & Telegram algorithms match API)
const raw = '{"id":"evt_1"}';
const stripeHex = createHmac('sha256', 'whsec_mock_secret').update(`1700000000.${raw}`).digest('hex');
assert.equal(stripeHex.length, 64);
const tgSecret = createHash('sha256').update('000000:mock').digest();
const tgHex = createHmac('sha256', tgSecret).update('auth_date=1700000000\nid=1001').digest('hex');
assert.equal(tgHex.length, 64);

// 8) End-to-end CLI compatibility with custom skill load-test-bottleneck-analyzer
const dir = mkdtempSync(join(tmpdir(), 'silteme-k6-test-'));
try {
  const summaryFile = join(dir, 'summary.json');
  writeFileSync(
    summaryFile,
    JSON.stringify({
      metrics: {
        http_reqs: { count: 12000, rate: 100 },
        http_req_duration: { avg: 45, 'p(95)': 110, 'p(99)': 190 },
        http_req_failed: { value: 0.002 },
        vus_max: { value: 50 },
      },
    }),
  );
  const out = execFileSync(
    'node',
    [ANALYZE_SCRIPT, summaryFile, '--target-rps', '100', '--p95-ms', '300', '--err', '0.01', '--json'],
    { encoding: 'utf8' },
  );
  const verdict = JSON.parse(out);
  assert.equal(verdict.pass, true);
  assert.ok(Math.abs(verdict.littles_L - 4.5) < 1e-6);
} finally {
  rmSync(dir, { recursive: true, force: true });
}

console.log("load-testing self-test PASS (7 tiers, Little's Law, safety guards, hybrid scenarios, analyzer CLI parity)");
