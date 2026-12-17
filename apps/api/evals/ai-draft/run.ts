// Golden-set eval for the AI page builder (AC-7.1): `pnpm eval:ai [--mode mock|live] [--out file.md]`.
//  - mock (default, CI on every PR): runs the full pipeline (gateway -> schema -> sanitizer -> checks) with the
//    deterministic MockGemini, so a change to the sanitizer, prompt contract or checks is gated offline.
//  - live: calls Gemini with GEMINI_API_KEY / GEMINI_MODEL. Run before promoting a prompt or model change.
// Gate: case pass rate >= 90 % AND zero invented prices (price grounding is a hard invariant).
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { LiveGemini, MockGemini, type AiGateway } from '../../src/integrations/gemini.js';
import { percentile, runChecks, type CheckResult, type GoldenCase } from './checks.js';

const PASS_RATE_MIN = 0.9;
const LIVE_P95_MAX_MS = 15_000;

interface CaseOutcome {
  id: string;
  ms: number;
  tokens: number;
  checks: CheckResult[];
  error?: string;
}

const { values } = parseArgs({
  options: { mode: { type: 'string', default: 'mock' }, out: { type: 'string' } },
});
const mode = values.mode === 'live' ? 'live' : 'mock';

function gateway(): { ai: AiGateway; model: string } {
  if (mode === 'mock') return { ai: new MockGemini(), model: 'mock-gemini' };
  const key = process.env.GEMINI_API_KEY;
  if (!key || key === 'mock') throw new Error('live mode needs GEMINI_API_KEY');
  const model = process.env.GEMINI_MODEL || 'gemini-3.1-flash-lite';
  return { ai: new LiveGemini(key, model), model };
}

const here = dirname(fileURLToPath(import.meta.url));
const cases: GoldenCase[] = readFileSync(join(here, 'golden.jsonl'), 'utf8')
  .split('\n')
  .filter((l) => l.trim())
  .map((l) => JSON.parse(l) as GoldenCase);

async function evalCase(ai: AiGateway, c: GoldenCase): Promise<CaseOutcome> {
  const t0 = performance.now();
  try {
    const draft = await ai.draftPage(c.source, c.locales);
    return { id: c.id, ms: performance.now() - t0, tokens: draft.tokens_used, checks: runChecks(draft, c) };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    return { id: c.id, ms: performance.now() - t0, tokens: 0, checks: [], error };
  }
}

const passed = (o: CaseOutcome) => !o.error && o.checks.every((c) => c.pass);

function report(model: string, outcomes: CaseOutcome[]) {
  const ms = outcomes.map((o) => o.ms);
  const passRate = outcomes.filter(passed).length / outcomes.length;
  const invented = outcomes.filter((o) =>
    o.checks.some((c) => c.name === 'price_grounding' && !c.pass),
  ).length;
  const p95 = percentile(ms, 95);
  const gates = {
    pass_rate: passRate >= PASS_RATE_MIN,
    price_grounding: invented === 0,
    latency: mode === 'mock' || p95 <= LIVE_P95_MAX_MS,
  };
  const names = [...new Set(outcomes.flatMap((o) => o.checks.map((c) => c.name)))];
  const perCheck = names.map((n) => {
    const rs = outcomes.flatMap((o) => o.checks.filter((c) => c.name === n));
    return `| ${n} | ${rs.filter((r) => r.pass).length}/${rs.length} |`;
  });
  const failures = outcomes
    .filter((o) => !passed(o))
    .map((o) => {
      const why =
        o.error ??
        o.checks
          .filter((c) => !c.pass)
          .map((c) => `${c.name}: ${c.detail}`)
          .join('; ');
      return `| ${o.id} | ${why} |`;
    });
  const md = [
    `# AI page-draft golden-set eval (${mode})`,
    '',
    `Model: \`${model}\` · cases: ${outcomes.length} · ${new Date().toISOString()}`,
    '',
    '| Metric | Value | Gate |',
    '| --- | --- | --- |',
    `| Case pass rate | ${(passRate * 100).toFixed(1)} % | ≥ ${PASS_RATE_MIN * 100} % ${gates.pass_rate ? '✅' : '❌'} |`,
    `| Cases with invented prices | ${invented} | 0 ${gates.price_grounding ? '✅' : '❌'} |`,
    `| Latency p50 / p95 | ${percentile(ms, 50).toFixed(0)} / ${p95.toFixed(0)} ms | ${mode === 'mock' ? 'n/a (mock)' : `≤ ${LIVE_P95_MAX_MS} ms ${gates.latency ? '✅' : '❌'}`} |`,
    `| Tokens | ${outcomes.reduce((s, o) => s + o.tokens, 0)} | — |`,
    '',
    '| Check | Passed |',
    '| --- | --- |',
    ...perCheck,
    '',
    failures.length ? '| Failed case | Reason |\n| --- | --- |\n' + failures.join('\n') : 'No failed cases.',
    '',
  ].join('\n');
  return { md, ok: Object.values(gates).every(Boolean) };
}

const { ai, model } = gateway();
const outcomes: CaseOutcome[] = [];
for (const c of cases) outcomes.push(await evalCase(ai, c)); // sequential: keeps live runs under rate limits
const { md, ok } = report(model, outcomes);
if (values.out) writeFileSync(values.out, md);
process.stdout.write(`${md}\n`);
if (!ok) {
  console.error('AI eval gate failed');
  process.exit(1);
}
