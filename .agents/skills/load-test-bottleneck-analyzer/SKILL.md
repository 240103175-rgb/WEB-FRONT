---
name: load-test-bottleneck-analyzer
description: Use after any k6 run in load-testing/ (tier 1/2/3, soak, spike) or when p95 latency, error rate or throughput misses an SLO. Turns a k6 summary plus server signals into a ranked bottleneck hypothesis with the next experiment, and never invents numbers.
---

# Load-test bottleneck analyzer

## Inputs (all must be real artifacts from the run)
- k6 summary: `k6 run --summary-export=load-testing/results/<run>/summary.json …`
- Run metadata: tier, target RPS, duration, git SHA, replicas and their sizes.
- Optional server signals for the same window: API p95 by route, DB pool wait, Redis hit ratio, CPU/memory per pod, 429/5xx counts.

If an input is missing, say so in the report. **Never estimate a number you did not measure.**

## Step 1: compute the facts
```
node .agents/skills/load-test-bottleneck-analyzer/scripts/analyze.mjs load-testing/results/<run>/summary.json \
  --target-rps 200 --p95-ms 300 --err 0.01
```
Output: achieved RPS versus target, p95/p99 versus SLO, error rate, the Little's Law concurrency `L = λ × W`, VU saturation, and threshold verdicts.

## Step 2: classify the bottleneck (first match wins)
1. **Client-bound**: VUs at max while achieved RPS < target and latency is flat → the generator is too small. Add VUs or arrival-rate executors. This is not a server problem.
2. **Rate-limited**: many 429s → test config or `RATE_LIMIT_*`; the test, not the system, failed.
3. **DB-bound**: p95 grows with load on DB-touching routes (checkout, slots) while page GETs stay flat; pool wait > 0. Check missing indexes (`EXPLAIN ANALYZE`), N+1 (`queryCount`), PgBouncer pool size.
4. **Cache miss storm**: page GET p95 high and Redis hit ratio < 0.95 → check that `page:{handle}:v{n}` version bumps are not too frequent and that TTLs are set.
5. **CPU-bound**: pod CPU near its limit with latency rising linearly → HPA thresholds or replica count; profile JSON serialization.
6. **External dependency**: slow or failing Stripe or Telegram calls → the breaker should open; verify that degradation (Kaspi fallback) kept the error rate low.
7. **Lock contention**: checkout of a single hot product or slot → 409s are expected (I3), so exclude them from the "error" rate but report them.

## Step 3: report
```
Run <id> (tier N, SHA abc123): <PASS|FAIL>
Facts: rps X/Y target, p95 A ms (SLO B), err C%, L=λW=D concurrent
Bottleneck: <class> — evidence: <metric + value + source file>
Next experiment: <one change> → expected effect → how we will measure it
```
One change per experiment. Commit the summary JSON and the report together under `load-testing/results/<run>/`.
