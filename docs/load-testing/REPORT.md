# Load-test report

> **Environment: local, single machine. NOT the production cluster.** Run on 2026-12-17 (#33).
> Every number below comes from `k6 --summary-export`. Raw evidence is in
> [`evidence/2026-12-17-local/`](evidence/2026-12-17-local/): `summary.json`, CPU and DB samples, and the
> output of the custom `load-test-bottleneck-analyzer` skill for every run.
> The cluster run (EKS, HPA, CDN in front) is still to do once the infra in #27/#28 is applied. Re-run with
> `TIER=ALL API_URL=… ./load-testing/run-tier.sh`.

## Setup
| | |
| --- | --- |
| Machine | AMD Ryzen 5 5600 (6 cores / 12 threads), 15.9 GB RAM, Windows 11. **k6, the API and Postgres share this one box** |
| API | `apps/api` production build (`node dist/server.js`), `EXTERNAL_APIS_MODE=mock`, `LOG_LEVEL=warn`, **no Redis** (in-process cache) |
| Database | PostgreSQL 16.6 (EDB binaries), local, `max_connections=200`, WAL archiving on, `log_min_duration_statement=200ms` |
| Data | `SEED_PAGES=100`: 102 pages, 304 products |
| Load | k6 v2.4.0, `suite.js` with all 4 personas (visitor 60 / creator 25 / power 10 / async 5), **`LOAD_PROFILE=full`** (pre-CDN worst case, every request hits the origin). Stages: ramp 20 s, hold 60 s, cool-down 10 s. Protocol VUs only (`ENABLE_BROWSER=false`, no Next.js server running) for the tier table; Web Vitals were a separate hybrid run (below) |
| Rate limits | Raised to 1 000 000/min for public and checkout, because all traffic comes from **one IP**. The leads endpoint keeps its hard-coded 10/min/IP, which is why every run shows 429s (see note 1) |

Target arrival rates are from `PLAN.md` (Little's Law, `full` profile), in iterations/s:

| 1K | 5K | 10K | 25K | 50K | 75K | 100K |
|---|---|---|---|---|---|---|
| 18 | 88 | 175 | 438 | 875 | 1 313 | 1 750 |

## Results
| Tier | API topology | Peak VUs | RPS | p50 | p95 | p99 | Public page p95 | Checkout p95 | 5xx | Checks | Iterations / dropped | SLO (p95 < 300, page < 150) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1K | 1 process | 9 | 65 | 1.3 ms | 4.5 ms | 6.2 ms | 2.4 ms | 10.1 ms | 0 % | 100 % | 1 475 / 0 | ✅ |
| 5K | 1 process | 27 | 301 | 1.0 ms | 3.0 ms | 5.3 ms | 1.9 ms | 7.5 ms | 0 % | 100 % | 6 759 / 0 | ✅ |
| 10K | 1 process | 51 | 623 | 1.2 ms | 3.7 ms | 6.0 ms | 2.4 ms | 9.2 ms | 0 % | 100 % | 13 530 / 0 | ✅ |
| 25K | 1 process | 228 | 1 449 | 6.5 ms | 240 ms | 385 ms | 135 ms | 456 ms | 0 % | 100 % | 32 100 / **1 682** | ⚠️ edge |
| 50K | 1 process | 621 | 1 800 | 2.0 ms | **826 ms** | 1 599 ms | 543 ms | 1 840 ms | 0 % | 100 % | 43 769 / **23 658** | ❌ **breaking point** |
| 50K | **4 processes** | 253 | 3 113 | 2.0 ms | **8.8 ms** | 17.5 ms | 5.1 ms | 25.6 ms | 0 % | 100 % | 67 426 / 0 | ✅ after fix #1 |
| 75K | 4 processes | 715 | 4 169 | 14.4 ms | 265 ms | 431 ms | 172 ms | 554 ms | 0 % | 100 % | 93 429 / 7 652 | ⚠️ p95 ok, page p95 over |
| 100K | 4 processes | 1 175 | 4 592 | 5.9 ms | 504 ms | 877 ms | 344 ms | 1 056 ms | 0 % | 100 % | 108 487 / 26 324 | ❌ |
| 100K | 8 processes | 1 229 | 4 623 | 36.6 ms | 482 ms | 797 ms | 363 ms | 1 072 ms | 0 % | 100 % | 108 547 / 26 264 | ❌ machine limit |

The first ramp (1K → 50K, `run-tier.sh TIER=ALL`) stopped at 50K, because k6 exits non-zero when thresholds are crossed. 75K and 100K were run after the fix.

**Notes**
1. **The "errors 1–2 %" in the analyzer output are all HTTP 429** from `POST /public/pages/:handle/leads` (hard-coded 10/min per IP; one load generator = one IP). 5xx were **0 in every run**, and every functional check passed (100 %). Real visitors have distinct IPs, so this is a test-harness artifact, not a capacity limit.
2. **Dropped iterations** = k6 could not start an iteration on time because all VUs were busy waiting on slow responses. This is the clearest saturation signal: by Little's Law, in-flight requests went from 9.6 (healthy 50K, 4 processes) to 443 (50K, 1 process).
3. No SQL statement crossed 200 ms in any run (Postgres slow log is empty). The database was never the limit.

## Web Vitals (k6/browser, real Chrome)
Hybrid run: `k6/browser` drives headless Chrome on a mobile viewport (390×844, Instagram in-app user agent) to `/@handle` and taps the buy button, while protocol VUs make the load. Web is a production Next.js build (`next build && next start`) against the same local API (4 processes). Evidence: [`evidence/2026-12-17-local/web-vitals/`](evidence/2026-12-17-local/web-vitals/).

| Run | Browser VUs | LCP med / p90 / p95 | FCP p95 | INP p95 | CLS max | TTFB p95 | Thresholds (p75) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Idle (1K tier, 66 RPS) | 2 | 556 / 592 / 676 ms | 676 ms | 24 ms | 0.003 | 30 ms | ✅ LCP < 2.5 s, FCP < 1.8 s, INP < 200 ms |
| Under 25K-tier load (370 it/s) | 4 | 498 / 876 / 906 ms | 906 ms | 31 ms | 0.007 | 506 ms | ✅ all three |

- **Pass, with margin:** LCP p95 stays under 1 s even while the API is saturated; the page is server-rendered from the API's page cache and the LCP element is the heading text (LCP = FCP).
- **TTFB is what degrades under load** (30 → 506 ms p95): it is the API queue from the 25K run (755 dropped iterations on this single machine, see above), not the browser.
- **Not measured here:** a real network (no throttling, no CDN, localhost) and real phones. Re-run on the dev cluster with `ENABLE_BROWSER=true BASE_URL=https://dev.<domain>`. `browser_http_req_failed` = 3.4 % in both runs (same rate idle and loaded, so not load-related); the k6 summary does not name the failing sub-request, so it is **not yet attributed**. Open item: re-run with `K6_BROWSER_DEBUG` or a HAR to find it.
- k6 printed Chrome cleanup errors on Windows (`unlinkat … lockfile`); they are file-lock noise when contexts close and are filtered out of the saved console logs.

## Bottleneck & tuning log
| # | Tier found | Symptom | Root cause (evidence) | Fix | Before → after |
|---|---|---|---|---|---|
| 1 | 25K → 50K | p95 240 → 826 ms, 23 658 dropped iterations, Little's Law L = 443 | **One Node.js event loop is CPU-bound.** The API process used ≈ 1.0 core for 90 s (93.5 CPU-s in 90 s) while Postgres had only 5–8 active sessions and no slow queries (`samples.txt`) | Horizontal scale: 4 API processes (`infra/drills/cluster.mjs`, the local stand-in for k8s replicas; in the cluster this is the HPA in `infra/k8s/silteme/templates/autoscaling.yaml`) | 50K: p95 **826 → 8.8 ms**, RPS 1 800 → 3 113, dropped 23 658 → **0** |
| 2 | 50K (hypothesis test) | — | Is the DB pool (`DB_POOL_MAX=10`) the queue? | Pool 10 → 30 on one process | p95 847 → 791 ms, dropped 24 071 → 22 018: **no real change → rejected**. The pool stays at 10 per replica (RDS Proxy fronts the DB in the cluster) |
| 3 | 75K → 100K | p95 265 → 504 ms with 4 processes; 8 processes give the same 4.6k RPS | **The single test machine is the limit:** 4 workers used ≈ 3.9 cores, k6 used ≈ 1.5 cores, plus Postgres, all on 6 physical cores. Doubling workers added no throughput | Not fixable on one box. Needs the cluster: load generator on separate machines, API replicas on separate nodes (HPA max 10), and the CDN profile | Open, verify on EKS |
| 4 | all tiers | 1–2 % 429 | Leads limit is a hard-coded 10/min/IP | Kept on purpose (anti-spam). The suite should spread leads over synthetic `X-Forwarded-For` only behind a trusted proxy. Tracked separately from server errors | n/a |

## What this means for production
- With the CDN in front (`LOAD_PROFILE=origin`), the 100K tier needs only **17 iterations/s at the origin**. That is below what one process handled at the 1K `full` tier (18 iterations/s at 4.5 ms p95).
- The `full` (no-CDN) worst case at 50K DAU needs **≥ 4 API replicas**. The 75K–100K `full` cases need more than one node. The HPA min/max should be validated with these numbers on EKS.
- One API process sustains about **1 450 RPS at p95 < 300 ms** on one Zen 3 core. Use that as the HPA sizing unit (target CPU 70 %).

## Reproduce
```bash
# Postgres 16 on :5433 with a migrated + seeded DB (SEED_PAGES=100), then:
cd apps/api && pnpm build && DATABASE_URL=postgres://postgres@127.0.0.1:5433/silteme PORT=4200 \
  RATE_LIMIT_PUBLIC_PER_MIN=1000000 RATE_LIMIT_CHECKOUT_PER_MIN=1000000 WORKERS=4 node ../../infra/drills/cluster.mjs
TIER=ALL LOAD_PROFILE=full RAMP=20s HOLD=60s COOLDOWN=10s API_URL=http://localhost:4200 ./load-testing/run-tier.sh
# Web Vitals: production web build on :3100, then (Windows: K6_BROWSER_EXECUTABLE_PATH=<chrome.exe>)
TIER=25K ENABLE_BROWSER=true BROWSER_VUS=4 LOAD_PROFILE=full RAMP=15s HOLD=45s COOLDOWN=5s \
  API_URL=http://localhost:4200 BASE_URL=http://localhost:3100 k6 run load-testing/suite.js
```
