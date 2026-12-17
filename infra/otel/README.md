# Observability — OpenTelemetry + Grafana LGTM (#30)

Implements ADR-0004: end-to-end distributed tracing (`trace_id`), structured JSON logging without PII, and RED/USE/SLO metrics across the entire request and async job path.

## Trace Propagation Path

```
Client → NGINX Ingress (traceparent injected)
       → Next.js Web (apps/web/instrumentation.ts + fetchPublicPage traceparent)
       → Fastify API (apps/api/src/telemetry.ts + app.ts onRequest/onSend)
           ├── PostgreSQL / Drizzle (auto-instrumented)
           ├── Redis cache (cache.public_page span + hit/miss metrics)
           ├── External APIs (external.stripe / telegram / resend / gemini spans)
           └── BullMQ enqueue (_otel traceparent carrier)
                 → Worker (apps/worker/src/telemetry.ts + main.ts extracts _otel)
                     → Telegram / Resend outbound fetch (same trace_id)
```

## Run LGTM Stack Locally

```bash
docker compose -f infra/otel/docker-compose.lgtm.yml up -d
```

| Service | Local URL | Purpose |
| --- | --- | --- |
| Grafana | `http://localhost:3001` | Pre-provisioned RED, USE & Business/SLO dashboards (`admin` / `silteme-dev`) |
| OTel Collector | `http://localhost:4318` (HTTP), `:4317` (gRPC) | Receives traces/metrics/logs, redacts PII, emits `spanmetrics` & `servicegraph` |
| Prometheus | `http://localhost:9090` | OTLP metrics storage + SLO alert evaluation (15s interval) |
| Loki | `http://localhost:3100` | Structured JSON logs indexed with `trace_id` structured metadata |
| Tempo | `http://localhost:3200` | Distributed trace storage + trace-to-logs / trace-to-metrics links |

Point `apps/api` and `apps/worker` at the collector:

```bash
export OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318
export DEPLOY_ENV=local
```

## Dashboards Provisioned Automatically

1. **`silteme-red-api.json` (RED):** RPS by route, 4xx/5xx error rate vs 0.5% SLO, Public Page p95 vs 150ms SLO, p50/p95/p99 latency, External API latency & circuit breakers, Loki error logs with clickable `trace_id` → Tempo links.
2. **`silteme-use-infra.json` (USE):** Pod CPU & memory utilization, HPA replica scaling, Postgres/PgBouncer active & waiting connections, Redis public page cache hit ratio (target ≥ 95%), BullMQ job throughput & processing latency.
3. **`silteme-business-slo.json` (Business & SLO):** 99.5% availability gauge, cache hit ratio gauge, open circuit breaker count, Kaspi vs Stripe checkout rate & outcomes, order state transitions & webhook deduplication.

## Verify End-to-End `trace_id` Correlation

```bash
TRACE_ID=4bf92f3577b34da6a3ce929d0e0e4736
curl -i -H "traceparent: 00-${TRACE_ID}-00f067aa0ba902b7-01" \
  http://localhost:4000/v1/public/pages/demo
# Response echoes:
#   traceparent: 00-4bf92f3577b34da6a3ce929d0e0e4736-...-01
#   traceparent-id: 4bf92f3577b34da6a3ce929d0e0e4736
# API JSON logs and Tempo trace share the exact trace_id.
```
