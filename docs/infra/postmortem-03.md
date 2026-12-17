# Postmortem 03: game day on AWS EKS (pod kill, node drain, RDS reboot)

| | |
| --- | --- |
| Date | 2026-12-17, 17:23–17:42 UTC (22:23–22:42 +05) |
| Type | **Planned game day** (chaos experiment), blameless format. Run against **production** (`silteme-prod`) on purpose, with mock external APIs and synthetic `chaos` orders that are cleaned before each experiment |
| Environment | EKS 1.33, 4 × m7i-flex.large, API image `83f4c42e1597` (7–10 replicas after the load test), RDS PostgreSQL 16 `db.t4g.micro` (single-AZ) behind in-cluster PgBouncer, ElastiCache Redis |
| Traffic | `infra/drills/chaos-probe.mjs` in a pod inside the cluster: 20 req/s, 80 % public page reads, 20 % checkout writes with a unique `Idempotency-Key`, `/readyz` once a second |
| Script | [`infra/drills/game-day-eks.sh`](../../infra/drills/game-day-eks.sh) (re-runnable; `SKIP_K1=1` to skip the pod-kill step) |
| Evidence | [`evidence/game-day-3-2026-12-17-eks/`](evidence/game-day-3-2026-12-17-eks/): `game-day.log`, per-second timelines, probe totals, drain output |
| Alerting | Grafana alert `SiltemeApiErrorRate` (API 5xx > 5 % for 30 s), contact point Telegram → on-call phone (@sdusilteme_bot) |

## Hypotheses
- **H1:** Killing every API pod at once is healed by the ReplicaSet in seconds, with a short, bounded error burst.
- **H2:** Draining a node is invisible to users: PDBs (`minAvailable: 1`) keep API and web serving while pods move.
- **H3:** A managed DB outage (RDS reboot) keeps cached public pages up, writes fail fast with a retryable 503, and nothing is lost or duplicated after clients retry with the same key.
- **H4:** The on-call phone gets an alert for a user-visible outage.

## Experiments and results
| # | Fault (t = 20 s) | Recovery | Requests ok / failed | Error window | Orders after replay |
| --- | --- | --- | --- | --- | --- |
| K1 | `kubectl delete pod -l app.kubernetes.io/name=api` (all 7 replicas) | ReplicaSet: all new pods Ready **9 s** after the kill | 1 733 / 60 (3.3 %) | 4 s (t = 25–28 s) | **358 rows, 358 distinct keys** (12 failed writes completed by the replay, no duplicate) |
| K2 | `kubectl drain` of the node running the most API pods | Drain complete in **17 s** (PDBs respected) | 2 989 / **0** | none | **597 rows, 597 distinct keys** |
| K3 | `aws rds reboot-db-instance` | RDS `available` again ~64 s after the call; API errors stopped at t = 47 s | 4 234 / 547 (11.4 %) | **28 s** (t = 19–47 s) | **956 rows, 956 distinct keys** (replay 955 accepted, 1 rejected) |

- **H1 ✅** Self-healing works: 9 s to Ready, 4 s of errors.
- **H2 ✅** Zero failed requests during a node drain.
- **H3 ⚠️ Partly.** *Data:* ✅ no order lost or duplicated, every failed write recovered by retrying with the same key. *Writes:* ✅ failed fast (probe p95 latency 2–32 ms during the outage window, no hanging requests). *Reads:* ❌ **public page reads failed 100 % for 28 s** (see root cause). Also 17 × 502 and 3 × 500 in the first 5 s before the API's fail-fast kicked in.
- **H4 ❌** The alert did **not** fire. The outage (28 s) was shorter than the rule's `for: 30 s` plus its 1-minute rate window.

## Root cause of the read outage (K3)
`/readyz` returns 503 when Postgres is unreachable. That is right for one broken pod, but the DB is shared by **every** replica. All API pods went NotReady together, the Service had no endpoints, and nginx answered 502/503 itself (the per-second timeline shows `ready: 503` and reads failing from t = 20 s). So cached pages in Redis, which need no DB, were not served.

The local game day (postmortem 01) kept serving reads during a DB crash only because there was no readiness gating there. **This failure mode only exists on Kubernetes**, which is why the cluster drill was needed.

## Action items
| # | Action | Owner | Tracking |
| --- | --- | --- | --- |
| 1 | Readiness must not depend on the shared DB. Keep the DB ping in a deep health check for alerting; writes already fail fast with 503 + `Retry-After`. Re-run K3 and expect reads to stay 100 % | Full-Stack | #86 |
| 2 | Alert faster on short full outages. Add a 15 s "API ready endpoints = 0" or "5xx > 50 % for 10 s" rule, and keep the 5 %/30 s rule for slow burns. Re-run K3 and confirm the phone gets it | Platform/SRE | #86 follow-up |
| 3 | First seconds of a DB loss give 502/500 instead of 503 (pool errors before the breaker trips). Map them to 503 + `Retry-After` | Full-Stack | #86 |
| 4 | Bare (controller-less) helper pods block `kubectl drain` (the first K2 attempt only cordoned the node). Run drill tooling as Jobs/Deployments | Platform/SRE | kept as [`k2-invalid-not-drained/`](evidence/game-day-3-2026-12-17-eks/k2-invalid-not-drained/) |

## What went well
- Idempotency held under three different faults: **1 911 synthetic orders, 0 duplicates**.
- PDBs and multi-node spread made a node drain invisible.
- Recovery needed no human action in K1/K2; K3 recovered when RDS did.
