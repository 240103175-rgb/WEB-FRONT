#!/usr/bin/env node
// Reads a k6 --summary-export JSON and prints SLO verdicts + Little's Law concurrency.
// Usage: node analyze.mjs <summary.json> [--target-rps N] [--p95-ms N] [--err 0.01] [--json]
//        node analyze.mjs --selftest   (synthetic input, checks the math only)
import { readFileSync } from 'node:fs';

const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? Number(process.argv[i + 1]) : dflt;
};

function errorRate(failed = {}) {
  if (failed.value !== undefined) return failed.value;
  const passes = failed.passes ?? 0;
  return passes / Math.max(1, passes + (failed.fails ?? 0));
}

function facts(m) {
  const dur = m.http_req_duration ?? {};
  return {
    requests: m.http_reqs?.count ?? 0,
    rps: m.http_reqs?.rate ?? 0,
    p95: dur['p(95)'],
    p99: dur['p(99)'],
    avgS: (dur.avg ?? 0) / 1000,
    vusMax: m.vus_max?.value ?? m.vus_max?.max,
    errRate: errorRate(m.http_req_failed),
  };
}

function verdictsFor(f, targetRps, p95Ms, errMax) {
  let p95 = 'missing';
  if (f.p95 !== undefined) p95 = f.p95 <= p95Ms ? 'pass' : 'fail';
  let throughput = 'n/a';
  if (targetRps !== undefined) throughput = f.rps >= targetRps * 0.95 ? 'pass' : 'fail';
  return { p95, errors: f.errRate <= errMax ? 'pass' : 'fail', throughput };
}

function hintsFor(v, f, L) {
  const hints = [];
  if (v.throughput === 'fail' && f.vusMax !== undefined && L >= f.vusMax * 0.9)
    hints.push('VUs saturated (L ≈ vus_max): likely client-bound, add VUs / use arrival-rate executor');
  if (v.p95 === 'fail' && v.errors === 'pass')
    hints.push('latency-bound: check DB pool wait, cache hit ratio, CPU');
  if (v.errors === 'fail')
    hints.push('errors: split by status (429 = rate limit config, 409 = expected contention, 5xx = server)');
  return hints;
}

export function analyze(summary, { targetRps, p95Ms = 300, errMax = 0.01 } = {}) {
  const f = facts(summary.metrics ?? {});
  const L = f.rps * f.avgS; // Little's Law: average in-flight requests
  const verdicts = verdictsFor(f, targetRps, p95Ms, errMax);
  return {
    requests: f.requests,
    rps: f.rps,
    target_rps: targetRps ?? null,
    p95_ms: f.p95 ?? null,
    p99_ms: f.p99 ?? null,
    error_rate: f.errRate,
    vus_max: f.vusMax ?? null,
    littles_L: L,
    verdicts,
    pass: !Object.values(verdicts).includes('fail'),
    hints: hintsFor(verdicts, f, L),
  };
}

if (process.argv.includes('--selftest')) {
  // Synthetic numbers to verify the arithmetic; NOT a measurement.
  const r = analyze(
    {
      metrics: {
        http_reqs: { count: 6000, rate: 100 },
        http_req_duration: { avg: 200, 'p(95)': 350 },
        http_req_failed: { value: 0 },
        vus_max: { value: 20 },
      },
    },
    { targetRps: 100, p95Ms: 300 },
  );
  const ok =
    Math.abs(r.littles_L - 20) < 1e-9 && r.verdicts.p95 === 'fail' && r.verdicts.throughput === 'pass';
  console.log(ok ? 'selftest ok' : `selftest FAILED ${JSON.stringify(r)}`);
  process.exit(ok ? 0 : 1);
}

const file = process.argv[2];
if (!file || file.startsWith('--')) {
  console.error('usage: analyze.mjs <summary.json> [--target-rps N] [--p95-ms N] [--err R] [--json]');
  process.exit(2);
}
const r = analyze(JSON.parse(readFileSync(file, 'utf8')), {
  targetRps: arg('target-rps'),
  p95Ms: arg('p95-ms', 300),
  errMax: arg('err', 0.01),
});
if (process.argv.includes('--json')) console.log(JSON.stringify(r, null, 2));
else {
  console.log(
    `requests ${r.requests}, rps ${r.rps.toFixed(1)}${r.target_rps ? ` / target ${r.target_rps}` : ''}`,
  );
  console.log(`p95 ${r.p95_ms} ms, p99 ${r.p99_ms} ms, errors ${(r.error_rate * 100).toFixed(2)}%`);
  console.log(`Little's Law L = λ·W = ${r.littles_L.toFixed(1)} in flight (vus_max ${r.vus_max})`);
  console.log(`verdicts ${JSON.stringify(r.verdicts)} → ${r.pass ? 'PASS' : 'FAIL'}`);
  for (const h of r.hints) console.log(`hint: ${h}`);
}
process.exit(r.pass ? 0 : 1);
