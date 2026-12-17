# Architecture — v0.1

## 1. Context

```mermaid
flowchart TB
  subgraph Users
    B[Buyer on phone<br/>from Instagram bio]
    C[Creator / seller]
    T[Team phone<br/>Telegram]
  end
  subgraph Edge
    CF[Cloudflare DNS + WAF + CDN<br/>silteme.kz]
  end
  subgraph K8s["Kubernetes (EKS or DOKS/k3s) — ns prod / dev"]
    ING[NGINX Ingress<br/>TLS cert-manager, rate limits, headers]
    WEB[web: Next.js 15<br/>ISR public pages + dashboard]
    API[api: Fastify + Drizzle]
    WK[worker: BullMQ]
    PGB[PgBouncer]
    COL[OTel Collector]
  end
  PG[(PostgreSQL managed)]
  RD[(Redis)]
  S3[(S3: avatars, digital files)]
  subgraph External APIs
    ST[Stripe Checkout + webhooks]
    TG[Telegram Bot API]
    RS[Resend]
    GM[Gemini]
  end
  OBS[Grafana LGTM<br/>obs.silteme.kz]
  ORC[Orchestrator<br/>LangGraph / custom graph]
  GH[GitHub Issues + Actions]

  B --> CF --> ING
  C --> CF
  ING --> WEB & API
  WEB --> API
  API --> PGB --> PG
  API --> RD
  API --> S3
  RD --> WK
  WK --> ST & TG & RS & GM
  ST -->|webhook| ING
  TG -->|webhook| ING
  WEB & API & WK --> COL --> OBS
  OBS -->|SLO alert| T
  T -->|voice/text| ORC --> GH
```

## 2. Hot path: public page (load-test target)

1. `GET silteme.kz/@aru_shop` → Cloudflare. Cached HTML (`s-maxage=60, stale-while-revalidate=600`) → served from edge.
2. Edge miss → Next.js ISR page. ISR cache hit → render from memory/disk.
3. ISR miss/revalidate → `GET api/v1/public/pages/aru_shop` → Redis `page:aru_shop:v{n}` → only on Redis miss go to Postgres (single query with `json_agg` for links + products).
4. Views/clicks: `navigator.sendBeacon` → `POST /public/pages/{h}/events` → Redis Stream, 202 immediately. Worker flushes in batches.

Creator write → bump `pages.version` → delete Redis key → call Next.js `revalidateTag('page:aru_shop')` → purge Cloudflare URL.

Expected effect: at 100K users the origin sees mostly event-ingest POSTs; page GETs are ~95%+ edge hits.

## 3. Write path: checkout

```mermaid
sequenceDiagram
  participant Buyer
  participant API
  participant PG as Postgres
  participant Q as Redis/BullMQ
  participant W as Worker
  participant S as Stripe
  participant TG as Telegram
  Buyer->>API: POST /public/checkout (Idempotency-Key)
  API->>PG: tx: insert order(pending) [+ booking held]
  alt stripe
    API->>S: create Checkout Session (timeout 5s, retry, breaker)
    API-->>Buyer: redirect url
    S-->>API: webhook checkout.session.completed (signed)
    API->>PG: insert payment_event (unique) + order→paid
  else kaspi
    API-->>Buyer: Kaspi link/QR + reference code
    Buyer->>API: "I paid" → awaiting_confirmation
  end
  API->>Q: enqueue notify_seller(order)
  W->>TG: sendMessage + inline [Confirm payment][Shipped]
  TG-->>API: callback_query → transition (idempotent)
  W->>Buyer: Resend receipt / download link
```

## 4. External API resilience

| API | Use | Timeout | Retry | Breaker / fallback |
| --- | --- | --- | --- | --- |
| Stripe | Checkout session, webhooks | 5 s | 3× exp+jitter (idempotency key) | breaker open → hide card option, Kaspi still works |
| Telegram Bot | seller notifications, login, phone-to-dev | 5 s | BullMQ retry 5× exp | notifications queue up; dashboard still shows orders |
| Resend | lead magnet, receipts | 5 s | BullMQ retry 5× | retried later; lead still stored |
| Gemini | AI page draft | 15 s | 1× | 503 problem → UI falls back to manual form |

Library: `undici` with `AbortSignal.timeout`, `cockatiel` (retry + circuit breaker). `EXTERNAL_APIS_MODE=mock` swaps all four for deterministic fakes (CI and load tests).

## 5. Tech stack

| Layer | Choice | ADR |
| --- | --- | --- |
| Monorepo | pnpm workspaces + Turborepo, TypeScript strict | ADR-0001 |
| Web | Next.js 15 App Router, ISR, Tailwind, next-intl (kk/ru) | ADR-0002 |
| API | Fastify 5 + `fastify-openapi-glue`/zod, Drizzle ORM | ADR-0001 |
| Contract | `openapi.yaml` → `openapi-typescript` client; CI drift check | ADR-0001 |
| Payments | Stripe Checkout + Kaspi manual-confirm | ADR-0003 |
| Queue | BullMQ on Redis | |
| DB | PostgreSQL 16 (RDS) + RDS Proxy (transaction-style pooling; `prepare: false` in the client) | Terraform `infra/terraform/data.tf` |
| Infra | Terraform + Helm, Kubernetes, cert-manager, NGINX Ingress, Cloudflare | ADR-0004 |
| Observability | OTel SDK (node auto-instrumentation) → OTel Collector → Grafana LGTM | ADR-0004 |
| Load | k6 (protocol) + k6/browser (Chromium) hybrid | |
| Orchestrator | LangGraph (Python) driving Claude Code headless in git worktrees | ADR-0005 (TBD) |

## 6. Environments

| | dev | prod |
| --- | --- | --- |
| Host | dev.silteme.kz, api.dev.silteme.kz | silteme.kz, api.silteme.kz |
| Namespace | `silteme-dev` | `silteme-prod` |
| Deploy | auto on PR merge to `main` + orchestrator previews | manual approval gate (GitHub Environment) |
| External APIs | Stripe test, Telegram test bot | Stripe live/test, prod bot |
