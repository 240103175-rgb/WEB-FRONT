#!/usr/bin/env node
// Heuristic scan of added lines in `git diff <base>...HEAD` for payment-invariant smells.
// Usage: node .agents/skills/payment-invariants-reviewer/scripts/scan.mjs [base-ref]
import { execFileSync } from 'node:child_process';

const base = process.argv[2] ?? 'origin/main';
const diff = execFileSync(
  'git',
  ['diff', '--unified=0', `${base}...HEAD`, '--', 'apps/api', 'apps/worker', 'packages'],
  {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  },
);

const RULES = [
  {
    id: 'I1',
    re: /status\s*[:=]\s*['"]paid['"]/,
    why: 'sets paid directly: must go through nextStatus + verified webhook/seller confirm',
    allow: /orderState\.ts|\.test\.ts/,
  },
  {
    id: 'MONEY',
    // toFixed only counts next to a money word: a percentage or a latency is not money (false positives on #20).
    re: /parseFloat|amount_minor\s*\/|Number\([^)]*price|(amount|price|money|total|tiyn|kzt)[^;]*toFixed\(|toFixed\([^;]*(amount|price|money|total)/i,
    why: 'float money handling: use integer tiyn',
  },
  {
    id: 'I3',
    re: /delete\s+from\s+bookings|drop\s+index[^;]*bookings_slot_uq/i,
    why: 'weakens double-booking protection',
  },
  {
    id: 'I2',
    re: /provider_event_id/,
    why: 'touches webhook dedupe: confirm unique (provider, provider_event_id) still enforced',
  },
  {
    id: 'PII',
    re: /log\w*\.(info|warn|error|debug)\([^)]*(phone|email)/i,
    why: 'possible PII in logs: mask or hash',
  },
  {
    id: 'IDEMP',
    re: /app\.(post|patch|put)\(/,
    why: 'new mutating route: does it accept Idempotency-Key when retryable?',
  },
  {
    id: 'I4',
    re: /UPDATE\s+(pages|links|products)|\.update\((pages|links|products)\)/i,
    why: 'page-affecting write: is invalidatePage() called?',
  },
  { id: 'I5', re: /download_url|signedDownloadUrl/, why: 'download URL path: signed, short TTL, paid-only?' },
  { id: 'WEBHOOK', re: /JSON\.parse\(.*(rawBody|body)/, why: 'parsing before signature verification?' },
];

let file = '';
let line = 0;
const hits = [];
for (const l of diff.split('\n')) {
  if (l.startsWith('+++ ')) file = l.slice(6);
  else if (l.startsWith('@@')) line = Number(/\+(\d+)/.exec(l)?.[1] ?? 0);
  else if (l.startsWith('+')) {
    for (const r of RULES) {
      if (r.re.test(l) && !(r.allow && r.allow.test(file)))
        hits.push({ rule: r.id, file, line, code: l.slice(1).trim().slice(0, 120), why: r.why });
    }
    line++;
  }
}

for (const h of hits) console.log(`[${h.rule}] ${h.file}:${h.line}\n    ${h.code}\n    → ${h.why}`);
console.log(`\n${hits.length} item(s) to justify in review (base ${base}).`);
