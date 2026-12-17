# Postmortem 01: game day, database crash and API kill (local)

| | |
| --- | --- |
| Date | 2026-12-17, 13:16–13:28 UTC (two runs: before and after the fix) |
| Type | **Planned game day** (chaos experiment), blameless format. Not a production incident |
| Environment | Local single machine: PostgreSQL 16.6 + built API (`node dist/server.js`), mock external APIs. **Not EKS/RDS** |
| Traffic | `infra/drills/chaos-probe.mjs`: 20 req/s, 80 % public page reads, 20 % checkout writes with a unique `Idempotency-Key`, and `/readyz` once a second |
| Script | `infra/drills/game-day-local.sh` (re-runnable) |
| Evidence | [`evidence/game-day-2026-12-17-before-fix/`](evidence/game-day-2026-12-17-before-fix/), [`evidence/game-day-2026-12-17-after-fix/`](evidence/game-day-2026-12-17-after-fix/) |

## Hypotheses
- **H1:** If Postgres crashes, public pages keep being served from cache, and writes fail fast with a retryable error.
- **H2:** No order is lost or duplicated if clients retry with the same `Idempotency-Key`.
- **H3:** If the API process is killed, it recovers in about 1 s once restarted, with no data impact.

## Experiments
| # | Fault | Injected at | Recovered at |
| --- | --- | --- | --- |
| E1 | `pg_ctl stop -m immediate` (crash, no clean shutdown) | t = 20 s | `pg_ctl start` at t = 40 s (crash recovery replays WAL) |
| E2 | `kill -9` of the API process (what an OOM kill or node loss does) | t = 20 s | restart at t = 30 s (stand-in for the kubelet restart) |

## What happened
**E1, before the fix (build at `main` 983e806)**
- ✅ **Reads: 100 % served during the whole outage** (13/s, p95 ≤ 4 ms) from the in-process page cache. H1 holds for reads.
- ❌ Writes failed from t = 20 s to t = 47 s: **27 s of write errors for a 20 s outage** (≈ 7 s extra for crash recovery and reconnects).
- ❌ Every DB error was logged as `unhandled error` (**20 log lines at level 50**) and returned **HTTP 500**. Clients could not tell "retry later" from "bug".
- ❌ `/readyz` did not answer within 2 s (it hung on a dead socket). In k8s this delays taking the pod out of the Service.
- ⚠️ **58 orders were committed although the client saw an error** (270 rows vs 212 client successes). The driver queued the queries while reconnecting, the client gave up after 5 s, and the server finished the write when Postgres came back. This is safe only if clients retry with the same key, and the replay step in this run was broken (relative `require` path), so H2 was **not verified** in run 1.

**E1, after the fix**
- Reads: 100 % again.
- Writes: 224 × 201, **11 × 503 + `Retry-After: 5`**, 55 × client timeout (5 s). **0 `unhandled error` lines** (19 `database unavailable` warnings instead).
- `/readyz`: **503 within 1 s** on every probe during the outage (19 of 19).
- **Idempotency replay:** all 290 keys (successes *and* failures) were re-sent. Before the replay the DB had 271 orders, after it **290 rows = 290 distinct keys**. Writes the client thought had failed returned the order that already existed. Writes that really failed were created once. **H2 holds: no duplicates, no loss once clients retry.**

**E2 (both runs)**
- Error window t = 19 → 31 s: the 10 s of downtime + ~1 s start-up. The API was back 1 s after restart (`healthz` 200).
- Replay: 193/193 accepted, **193 rows = 193 distinct keys**. **H3 holds.** In the cluster, ≥ 2 replicas + PDB + readiness would make this invisible to users.

## Impact (if it had been production)
- Buyers could browse but not check out for ~27 s per DB crash.
- Before the fix, sellers' alerts would have fired as a **5xx bug** (`SiltemeHighErrorRate`) instead of a dependency outage, sending on-call to the code instead of the database.

## Root causes
1. The global error handler mapped every non-`ProblemError` to 500, including driver connection errors (`ECONNREFUSED`, `57P03 cannot_connect_now`).
2. `/readyz` awaited `SELECT 1` without a deadline.
3. The postgres.js driver queues queries while it reconnects. Combined with client timeouts, this means "the client saw a failure" ≠ "nothing was written". This is by design and correct **only** with idempotency keys.

## Fixes (this PR)
| Fix | Where | Test |
| --- | --- | --- |
| DB-unavailable errors → `503 Service Unavailable` + `Retry-After: 5` + RFC 9457 body, logged at warn | `apps/api/src/lib/resilience.ts` (`isDbUnavailable`), `apps/api/src/app.ts` | `test/integration/db-outage.test.ts` |
| `/readyz` has a 1 s deadline → 503 | `withDeadline` in `resilience.ts` | same |
| Spec: `ServiceUnavailable` response, documented on `POST /public/checkout` ("retry with the same Idempotency-Key") | `docs/specs/openapi.yaml` (spec first, client regenerated) | contract tests |
| Probe records every write key; the drill replays all keys and checks `rows == distinct keys` | `infra/drills/*` | the drill itself |

## Follow-up run: fail-fast gate (#68)
After the first DB-unavailable error (or a failed `/readyz`), writes get an immediate `503` + `Retry-After: 2`; one trial write per 2 s and any passing `/readyz` reopen the gate. Re-run of E1 the same day (`evidence/game-day-2026-12-17-db-gate/`):

| E1 writes | After fix (above) | With the gate |
| --- | --- | --- |
| Client timeouts (waited 5 s) | 55 | **5** |
| Fast 503 + Retry-After | 11 | 85 |
| Error window | s20 → s45 | s20 → s48 (the gate waits for a trial or a readiness pass: ~3 s longer) |
| Replay of all keys | 290 rows = 290 keys | **290 rows = 290 keys** |

Trade-off accepted: a few seconds longer error window in exchange for buyers getting an answer at once (and the web retrying it for them, below) instead of a 5 s hang.

## Action items
| # | Action | Owner | Issue |
| --- | --- | --- | --- |
| 1 | ✅ Fail fast while the DB is down (`createDbGate`, 55 → 5 hung writes) | Dev | #68 |
| 2 | ✅ Web checkout retries 503 / network errors with the same key (1, 2, 4 s) and shows "повторяем…" (`apps/web/lib/retry.ts`) | Dev | #68 |
| 3 | Repeat E1/E2 on EKS + RDS Multi-AZ (RDS failover instead of a crash) and with 2+ API replicas | Infra | #34 |
| 4 | ✅ `SiltemeHighErrorRate` excludes 503; new `SiltemeDatabaseUnavailable` pages (metric `silteme_db_unavailable_total`) | Infra | #68 |
