# Load-test report

Two runs on 2026-12-17 (#33):
1. **[Cluster run on AWS EKS](#cluster-run-aws-eks-prod-2026-12-17)**: the production stack on `silteme.org.kz`. This is the run that counts for capacity.
2. **[Local single-machine run](#local-run-single-machine)**: the earlier baseline, kept for the per-process sizing numbers.

Every number comes from `k6 --summary-export`. Raw evidence for the cluster run is in
[`evidence/2026-12-17-eks/`](evidence/2026-12-17-eks/), and for the local run in [`evidence/2026-12-17-local/`](evidence/2026-12-17-local/).

## Cluster run (AWS EKS, prod, 2026-12-17)

| | |
| --- | --- |
| Cluster | EKS 1.33, eu-central-1. **2 × m7i-flex.large** at the start, scaled to **4 × m7i-flex.large** (8 vCPU, 32 GiB) for the measured run (see bottleneck 1). AWS Free plan, on-demand |
| App | Helm release `silteme` in `silteme-prod`, image `83f4c42e1597` (includes the #77 job-id fix). API HPA min 2 / max 30 at 65 % CPU, web min 2, worker min 1. `EXTERNAL_APIS_MODE=mock` |
| Data | RDS PostgreSQL 16 `db.t4g.micro` behind in-cluster **PgBouncer** (transaction pooling, 2 replicas), ElastiCache Redis `cache.t4g.micro`. `SEED_PAGES=100` (101 pages) |
| Load generator | k6 v1.4.2 in a pod inside the cluster (`loadtest` namespace, PSS `restricted`, 1 vCPU / 3 GiB limit), **so the numbers measure the cluster, not a home uplink**. From a laptop in Almaty, TCP connect alone was 0.6–1.0 s, which made laptop results meaningless. The k6 `hosts` override did not keep traffic in-cluster: nginx saw the **NAT gateway IP**, so requests went out of the VPC and back in through the public endpoint. Each request therefore includes a NAT + public load-balancer hop |
| Rate limits | App limits raised to 1 000 000/min. The k6 source IPs (VPC CIDR + NAT IP) were whitelisted in the ingress `limit-rps` for the test only. The leads endpoint keeps its hard-coded 10/min/IP, which is the ~1–4 % "failed requests" in every row |
| Stages | ramp 20 s, hold 60 s, cool-down 10 s, all 4 personas (visitor 60 / creator 25 / power 10 / async 5), protocol VUs only |

| Tier | Profile | Max VUs | RPS | p50 | p95 | p99 | Public page p95 | Checkout p95 | 5xx | Failed req | Checks | Iterations / dropped | SLO |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1K | origin | 9 | 18 | 21 ms | 40 ms | 65 ms | 37 ms | 120 ms | 0.00 % | 4.10 % | 100.0 % | 339 / 0 | ✅ |
| 5K | origin | 27 | 18 | 22 ms | 44 ms | 72 ms | 48 ms | 64 ms | 0.00 % | 4.57 % | 100.0 % | 340 / 0 | ✅ |
| 10K | origin | 51 | 18 | 24 ms | 48 ms | 88 ms | 44 ms | 91 ms | 0.00 % | 4.21 % | 100.0 % | 337 / 0 | ✅ |
| 25K | origin | 128 | 24 | 23 ms | 46 ms | 69 ms | 45 ms | 105 ms | 0.00 % | 3.05 % | 100.0 % | 489 / 0 | ✅ |
| 50K | origin | 253 | 34 | 22 ms | 47 ms | 70 ms | 45 ms | 84 ms | 0.00 % | 2.44 % | 100.0 % | 714 / 0 | ✅ |
| 75K | origin | 376 | 47 | 21 ms | 44 ms | 64 ms | 43 ms | 71 ms | 0.00 % | 1.53 % | 100.0 % | 1 013 / 0 | ✅ |
| 100K | origin | 504 | 64 | 21 ms | 43 ms | 63 ms | 43 ms | 72 ms | 0.00 % | 1.13 % | 100.0 % | 1 323 / 0 | ✅ |
| 1K | full | 11 | 68 | 20 ms | 36 ms | 53 ms | 27 ms | 62 ms | 0.00 % | 0.97 % | 100.0 % | 1 471 / 2 | ✅ |
| 5K | full | 45 | 310 | 22 ms | 51 ms | 103 ms | 39 ms | 123 ms | 0.00 % | 1.04 % | 100.0 % | 6 731 / 28 | ✅ |
| 10K | full | 127 | 567 | 33 ms | 259 ms | 760 ms | 208 ms | 1 107 ms | 0.00 % | 1.28 % | 100.0 % | 12 502 / 1028 | ❌ |
| 25K | full | 315 | 627 | 207 ms | 1 458 ms | 3 772 ms | 1 263 ms | 7 187 ms | 0.00 % | 2.12 % | 100.0 % | 15 327 / 18456 | ❌ |
| 50K | full | 628 | 547 | 127 ms | 4 960 ms | 10 384 ms | 3 918 ms | 14 584 ms | 0.00 % | 2.70 % | 100.0 % | 14 482 / 52946 | ❌ |
| 75K | full | 939 | 345 | 67 ms | 13 693 ms | 27 099 ms | 10 855 ms | 30 015 ms | 0.73 % | 3.85 % | 99.0 % | 10 513 / 90569 | ❌ |
| 100K | full | 1253 | 511 | 20 ms | 14 331 ms | 30 017 ms | 12 147 ms | 30 020 ms | 46.82 % | 48.39 % | 46.3 % | 23 834 / 110956 | ❌ |

**Reading the table**
- **`origin` (CDN in front, the production plan): all 7 tiers pass, 1K → 100K.** p95 stays at 40–48 ms, public page p95 37–48 ms, 0 % 5xx, 0 dropped iterations. At 100K DAU the origin only sees ~64 RPS.
- **`full` (no CDN, every request hits the origin): passes at 1K and 5K (310 RPS, p95 51 ms). Breaks at 10K** (567 RPS: public page p95 208 ms > 150 ms SLO, 1 028 dropped iterations). From 25K up, throughput plateaus at **~550–630 RPS** while latency climbs to seconds. That is the saturation point of this 8-vCPU cluster.
- At 75K/100K `full`, **5xx appear (0.7 % → 47 %)**. Of the 24 235 nginx 503s, only 34 came from the API. The rest have no upstream (`upstream_response_time 0.000`): nginx's per-IP `limit-connections: 50` returned them, because ~1 250 VUs shared one NAT IP ([`nginx-5xx-after-full-100K.txt`](evidence/2026-12-17-eks/nginx-5xx-after-full-100K.txt)). That is a harness artifact. The seconds-long latency before that point is real saturation.

### Bottlenecks found on the cluster
| # | Symptom | Root cause (evidence) | Fix | Before → after |
|---|---|---|---|---|
| 1 | First full-profile run on 2 nodes: HPA wanted **11 API replicas**, 9 stuck `Pending` ("0/2 nodes: Insufficient cpu"). Nodes at 83–95 % CPU | **No node capacity and no cluster autoscaler.** CPU *requests* were 96–98 % allocated even at idle (actual use 4–8 %) ([`two-node-hpa-pending.txt`](evidence/2026-12-17-eks/two-node-hpa-pending.txt)) | Node group scaled 2 → 4 (`aws eks update-nodegroup-config`; the module ignores `desired_size` drift). Next: Cluster Autoscaler or Karpenter, and right-size requests | Scheduling capacity 2 → **10 API replicas** running; full 5K passes |
| 2 | Even on 4 nodes, `full` ≥ 10K saturates at ~600 RPS; HPA again shows pending pods ([`cluster-samples.txt`](evidence/2026-12-17-eks/cluster-samples.txt)) | 8 vCPU are shared by API, web, worker, PgBouncer, ingress, the LGTM stack and the k6 pod itself. The local run measured ~1 450 RPS per API process on a full desktop core; an m7i-flex vCPU under contention gives much less | **Keep the CDN in front** (the `origin` profile holds 100K with p95 48 ms). Without a CDN, 10K+ DAU needs more nodes. Run k6 from a separate machine for a clean ceiling | Open: budget-bound on the Free plan |
| 3 | ~40 % of requests through the NLB timed out; in-cluster k6 got `dial: i/o timeout` | The node SG allowed node-to-node only on 53 and 1025–65535, while ingress-nginx listens on 80/443 (#79) | SG rule 80–443 node-to-node + `externalTrafficPolicy: Local` (PR #80, applied with Terraform) | 3–5/8 → **8/8** per NLB IP; in-cluster 30/30 |
| 4 | Lead capture returned **500** in the first smoke on real Redis | BullMQ rejects `:` in custom job ids; unit tests used `InlineQueue` (#77) | Regression test first (5/5 red), then `toBullJobId()` (PR #78, merged) | smoke checks 93.5 % → **100 %** |
| 5 | Full-profile errors were 47–93 % in the first 4-node attempt | Test harness: nginx `limit-rps 30` per IP hit the NAT gateway IP, which was not whitelisted ([`summaries-full-nat-rate-limited/`](evidence/2026-12-17-eks/summaries-full-nat-rate-limited/)) | Whitelisted the NAT IP for the test | Checks 8.7–96 % → **99–100 %** (until 100K) |

After the test, the ingress whitelist and app rate limits go back to the `values-prod.yaml` defaults.

---

## Local run (single machine)

> **Environment: local, single machine. NOT the production cluster.** Kept as the per-process baseline.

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
