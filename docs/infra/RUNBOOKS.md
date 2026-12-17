# Silteme On-Call Runbooks (`RB-01` – `RB-07`)

Referenced by `infra/otel/alerts/slo-rules.yaml` and the read-only AI On-Call Responder (`orchestrator/src/oncall/`).

## RB-01 — High API 5xx Error Rate (`SiltemeHighErrorRate`)
- **Trigger:** 5xx rate > 1% for 1m (availability SLO 99.5%).
- **Read-only diagnosis:**
  1. Open `Silteme — RED` dashboard; identify the top failing `http_route`.
  2. Click a `trace_id` from the AI evidence packet or Loki error logs to inspect the failing span in Tempo.
  3. Check `/readyz` across pods (`kubectl get pods -n silteme-prod`) and compare against the most recent deploy commit.
- **Human mitigation:** If caused by a recent release, roll back via `helm rollback silteme-api` or GitHub Environment redeploy of previous tag.

## RB-02 — Public Page Slow TTFB / Low Cache Hit Ratio (`SiltemePublicPageSlowTTFB`, `SiltemeCacheHitRatioLow`)
- **Trigger:** `/v1/public/pages/:handle` p95 > 150ms (critical > 500ms) or Redis hit ratio < 90% for 1m.
- **Read-only diagnosis:**
  1. Check `Silteme — USE` dashboard for Redis memory pressure/evictions and PgBouncer waiting clients.
  2. Verify `cache.public_page` spans in Tempo (`cache.hit=false` spikes indicate invalidation storm or Redis restart).
- **Human mitigation:** Verify Redis TTL (600s) and `maxmemory-policy allkeys-lru`; confirm no runaway write loop calling `invalidatePage()`.

## RB-03 — Checkout 5xx Spike (`SiltemeCheckoutErrorRate`)
- **Trigger:** `POST /v1/public/checkout` 5xx rate > 1% for 1m (note: 409 slot conflicts are expected and excluded).
- **Read-only diagnosis:**
  1. Inspect `orders.checkout` spans and Postgres lock/unique-constraint logs in Loki.
  2. Confirm whether Stripe breaker is open (`RB-04`); Stripe outages must degrade to 409 Kaspi fallback, never 5xx.
- **Human mitigation:** Check DB transaction pool (`RB-06`), roll back any broken checkout migration/release.

## RB-04 — External API Circuit Breaker Open (`SiltemeExternalBreakerOpen`)
- **Trigger:** `silteme_circuit_breaker_open >= 1` for 1m (`stripe`, `telegram`, `resend`, or `gemini`).
- **Expected degradation:**
  - **Stripe open:** Card option hidden on storefront; Kaspi checkout continues working (AC-3.6).
  - **Telegram / Resend open:** BullMQ queues jobs with 5× exponential backoff; orders still persist in Postgres.
  - **Gemini open:** AI draft returns 503 Problem JSON; UI falls back to manual form.
- **Human action:** Check upstream status page; breaker automatically half-opens after 30s.

## RB-05 — BullMQ Worker Failures (`SiltemeQueueFailuresHigh`)
- **Trigger:** `silteme_queue_jobs_total{outcome="failed"}` > 0.1/s for 1m.
- **Read-only diagnosis:** Query Loki `{service_name="silteme-worker"} | json | level="error"` and correlate by `trace_id`.
- **Human mitigation:** Verify external API quota/429s and Redis health; replay dead-letter jobs after upstream recovery.

## RB-06 — DB Pool Saturation (`SiltemeDbPoolSaturation`)
- **Trigger:** `pgbouncer_pools_client_waiting_connections > 0` for 1m.
- **Read-only diagnosis:** Inspect `pg_stat_activity` for long-running queries or missing index scans (`EXPLAIN ANALYZE`).
- **Human mitigation:** Increase PgBouncer `default_pool_size` carefully within Postgres `max_connections` or terminate runaway analytical queries.

## RB-07 — Service Target Down (`SiltemeServiceDown`)
- **Trigger:** `up == 0` for 30s.
- **Read-only diagnosis:** `kubectl get pods,events -n silteme-prod` and `kubectl logs --previous` on crashed pods.
- **Human mitigation:** Inspect OOMKilled / CrashLoopBackOff cause; revert bad config/image before scaling.

## RB-08 — Database unreachable (`503 database unavailable`)
Learned in [postmortem-01](postmortem-01.md).
1. **Symptoms:** API logs `database unavailable` (warn), checkout returns 503 + `Retry-After`, `/healthz/db` returns 503 while `/readyz` stays 200 with `"db":"down"` (#86), so pods stay in the Service and public pages still load (cache).
2. **Check:** RDS console or `aws rds describe-events` (failover? maintenance?), RDS Proxy target health, and security groups.
3. **Do not** restart the API pods: they are healthy and will reconnect by themselves. Restarting only drops the in-memory page cache that keeps reads alive.
4. **After recovery:** verify `select count(*), count(distinct idempotency_key) from orders where created_at > now() - interval '1 hour'` gives equal numbers (no duplicates).
5. **Data loss?** Follow the PITR runbook in [backup-restore-drill.md](backup-restore-drill.md).

## RB-09 — Card payments unavailable (Stripe breaker open)
Learned in [postmortem-02](postmortem-02.md).
1. **Symptoms:** checkout with `payment_method=stripe` returns `409` with `fallback: ["kaspi"]`; metric `silteme_circuit_breaker_open{upstream="stripe"}` = 1; no 5xx.
2. **Check:** <https://status.stripe.com>, then `silteme_external_api_duration_ms{upstream="stripe"}` and error counts: timeouts (black hole) or fast 5xx?
3. **Buyers are not blocked:** Kaspi transfer still works. Tell sellers in the Telegram channel if it lasts > 15 min.
4. **Recovery is automatic:** 30 s after the breaker opens, the next card checkout is a trial call; one success closes the breaker. If it stays open while Stripe is healthy, check egress/DNS from the pods (`kubectl exec … -- curl -sI https://api.stripe.com`). Restarting pods also resets the breaker.
5. **After:** reconcile orders left `failed` by the fallback (`select count(*) from orders where status='failed' and payment_method='stripe' and created_at > now() - interval '1 hour'`); buyers may have paid by Kaspi instead.
