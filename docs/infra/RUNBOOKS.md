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
