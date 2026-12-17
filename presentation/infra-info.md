# Silteme — Infrastructure, Observability & Load Testing Info Sheet

> **Target Architecture (ADR-0004):** Cloudflare CDN/WAF (`silteme.kz`) → NGINX Ingress (TLS cert-manager, rate limits, security headers, OTel `traceparent`) → Managed Kubernetes (`silteme-prod`, `silteme-dev`) running `web`, `api`, `worker`, PgBouncer → PostgreSQL 16 + Redis + S3 → Grafana LGTM (`obs.silteme.kz`).

---

## 1. Hot-Path Caching & Scalability Architecture

Public storefront reads (`GET /@handle`) are the dominant load path during Instagram Reels/Stories traffic spikes:

```
Buyer (mobile IG) ──► Cloudflare CDN (s-maxage=60, stale-while-revalidate=600) [~95% edge hit]
  ──(miss)──► Next.js 15 ISR (`revalidate: 60`, tag `page:{handle}`)
  ──(miss)──► Fastify API ──► Redis `page:{handle}:v{n}` (TTL 600s) [0 Postgres queries on hit]
  ──(miss)──► PostgreSQL 16 via PgBouncer (transaction pooling)

Analytics beacons: `navigator.sendBeacon` ──► `POST /v1/public/pages/:h/events` (202)
  ──► Redis Stream (`XADD clicks`) ──► Worker batch flush (every 5s) ──► `click_daily` rollup
```

- **Write Invalidation:** Any seller update to profile, links, or products atomically bumps `pages.version`, deletes `page:handle:{h}` and `page:{h}:v{n-1}` in Redis, and triggers Next.js on-demand `revalidateTag`.
- **Zero-Downtime Probes:** Liveness (`/healthz`, process-only) vs Readiness (`/readyz`, checks `SELECT 1`); graceful `SIGTERM` drains in-flight HTTP requests and BullMQ jobs before closing DB/Redis pools.
- **Security Headers (Defense in Depth):** CSP (`frame-ancestors 'none'`), HSTS (`max-age=31536000; preload`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`.

---

## 2. Full-Stack Observability: OpenTelemetry + Grafana LGTM (#30)

Implemented in `apps/api/src/telemetry.ts`, `apps/api/src/lib/metrics.ts`, `apps/worker/src/telemetry.ts`, `apps/web/instrumentation.ts`, and `infra/otel/`.

### End-to-End `trace_id` Propagation
1. **NGINX Ingress** (`infra/otel/k8s/ingress-otel-configmap.yaml`): injects W3C `traceparent` and writes JSON access logs with `$opentelemetry_trace_id`.
2. **Next.js Web** (`apps/web/instrumentation.ts` + `lib/api.ts`): propagates `traceparent` on server-side ISR fetches to API.
3. **Fastify API** (`apps/api/src/app.ts` + `lib/metrics.ts`): extracts/preserves `trace_id` & `span_id`, injects them into Pino structured JSON logs (with PII redaction) and RFC 7807 error responses, records custom RED + domain OTel metrics, and attaches `_otel.traceparent` carrier when enqueuing BullMQ jobs.
4. **BullMQ Worker** (`apps/worker/src/main.ts`): extracts `_otel.traceparent`, runs jobs inside a child consumer span, and propagates the same `trace_id` to outbound Telegram/Resend calls.
5. **OTel Collector Contrib** (`infra/otel/collector-config.yaml`): runs `memory_limiter`, `attributes/redact_pii` (defense-in-depth PII hashing/deletion), `spanmetrics` & `servicegraph` connectors, exporting to **Tempo** (traces), **Prometheus** (metrics via OTLP), and **Loki** (structured metadata `trace_id` logs).

### Provisioned Grafana Dashboards (`infra/otel/grafana/dashboards/`)
- **`silteme-red-api.json` (RED):** Total RPS, 5xx error rate vs 0.5% SLO, Public Page p95 vs 150ms SLO, p50/p95/p99 latency by route, External API latency & circuit breakers, Loki error logs with clickable `trace_id` → Tempo links.
- **`silteme-use-infra.json` (USE):** Pod CPU/Memory utilization, HPA desired vs current replicas, Postgres/PgBouncer active & waiting connections, Redis cache hit ratio (target ≥ 95%), BullMQ job rates & processing p95.
- **`silteme-business-slo.json` (Business & SLO):** 99.5% availability gauge, cache hit ratio gauge, open breaker count, Kaspi vs Stripe checkouts, order state transitions & webhook deduplication.

---

## 3. `< 2 min` SLO Alerting & Read-Only AI On-Call Responder (#31)

- **SLOs & Rules (`infra/otel/alerts/slo-rules.yaml`):** 9 rules evaluated every **15s** (`for: 1m`, `30s` for `ServiceDown`): `SiltemeHighErrorRate` (> 1% 5xx), `SiltemePublicPageSlowTTFB` (> 150ms) / `CriticalTTFB` (> 500ms), `SiltemeCheckoutErrorRate`, `SiltemeCacheHitRatioLow` (< 90%), `SiltemeExternalBreakerOpen`, `SiltemeQueueFailuresHigh`, `SiltemeDbPoolSaturation`, `SiltemeServiceDown`.
- **Alert Timing Budget:** Prometheus eval (15s) + `for: 1m` (60s) + Alertmanager `group_wait` (10–15s) + parallel read-only telemetry fetch (< 6s) + triage & Telegram post (< 10s) = **~95–106 s (< 2 min SLA)**.
- **Fan-Out & Graceful Degradation (`infra/otel/alertmanager.yml`):** Routes simultaneously to **direct Telegram** AND the **AI On-Call Responder** (`orchestrator/src/oncall/`, port 4100). If Prometheus, Loki, Tempo, or Gemini is unreachable, the responder falls back to deterministic heuristic triage and still sends a partial evidence packet.
- **Strictly Read-Only Security:** Zero mutating ports or cluster write tokens; timing-safe shared secret auth; 5-minute fingerprint deduplication; mandatory `redactPii()` scrubbing before LLM/Telegram; maps every alert to runbooks `RB-01`–`RB-07` (`docs/infra/RUNBOOKS.md`).

---

## 4. Hybrid Load Testing Suite `1K → 100K` (#32)

Implemented in `load-testing/` (`suite.js`, `smoke.js`, `run-tier.sh`, 5 persona modules) and documented in `docs/load-testing/PLAN.md`.

- **Little's Law Model:** Peak hour = 15% of DAU, average session $W = 120\text{ s}$, concurrent VUs $L = \lambda_{\text{user}} \times 120$:

| Tier (DAU) | Peak Users/h | Arrival $\lambda_{\text{user}}$ | Little's Law $L$ (VUs) | Origin RPS (`origin`) | Pre-CDN Stress (`full`) | Browser VUs (`k6/browser`) |
| --- | --- | --- | --- | --- | --- | --- |
| **1K** | 150 | 0.042/s | 5.0 | 2 iter/s | 18 iter/s | 2 |
| **5K** | 750 | 0.208/s | 25.0 | 2 iter/s | 88 iter/s | 5 |
| **10K** | 1 500 | 0.417/s | 50.0 | 2 iter/s | 175 iter/s | 10 |
| **25K** | 3 750 | 1.042/s | 125.0 | 5 iter/s | 438 iter/s | 15 |
| **50K** | 7 500 | 2.083/s | 250.0 | 9 iter/s | 875 iter/s | 25 |
| **75K** | 11 250 | 3.125/s | 375.0 | 13 iter/s | 1 313 iter/s | 35 |
| **100K** | 15 000 | 4.167/s | 500.0 | 17 iter/s | 1 750 iter/s | 50 |

- **Personas (`PERSONA_WEIGHTS`):** Visitor/Buyer 60% (page GET, beacons, slots, 15% checkout with 409 tracked separately), Creator 25% (signed Telegram auth, link CRUD invalidating Redis, analytics), Power User 10% (7d/30d/90d analytics + cursor pagination), Async Heavy 5% (signed Stripe fresh+duplicate webhooks, Telegram webhook, lead capture), plus **hybrid `k6/browser` Chromium mobile VUs** measuring `LCP < 2500ms`, `FCP < 1800ms`, `INP < 200ms`.
- **Guardrails & Analysis:** Refuses `/health*` targets; enforces `EXTERNAL_APIS_MODE=mock`; `run-tier.sh` exports `summary.json` directly into `.agents/skills/load-test-bottleneck-analyzer/scripts/analyze.mjs`.

---

## 5. Honest Infrastructure Readiness Status

| Component | Status | Notes |
| --- | --- | --- |
| OTel SDK + Collector + LGTM Compose + 3 Dashboards (`#30`) | **Complete & tested** | Ready to start via `docker compose -f infra/otel/docker-compose.lgtm.yml up` |
| SLO Rules + Alertmanager + Read-Only AI On-Call + Runbooks (`#31`) | **Complete & tested** | 6 automated tests + local `oncall simulate` verified (27ms collection) |
| Hybrid k6 + k6/browser 1K–100K Suite (`#32`) | **Complete & verified** | Little's Law, safety guards, signatures & analyzer parity verified |
| Cloud Provisioning (`.kz` DNS, Terraform, Helm, CI/CD) (`#26`–`#29`) | **Pending cloud/infra** | Skeleton in `infra/`; awaiting cloud account & `.kz` domain |
| 7-Tier Load Run + Web Vitals (`#33`) | **Done locally**, cluster re-run pending | Breaking point 50K on 1 process (p95 826 ms) → 4 processes p95 8.8 ms; 100K = machine limit; 5xx 0. LCP p95 0.91 s under 25K load. `docs/load-testing/REPORT.md` |
| 2× Chaos Game Days + Backup Drill (`#34`) | **Done locally**, cluster re-run pending | DB crash + API kill (postmortem-01), Stripe 503 + black hole (postmortem-02): 4 bugs fixed with tests. PITR restore in 4 s, RPO 0 (`backup-restore-drill.md`) |
