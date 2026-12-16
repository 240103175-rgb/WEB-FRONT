# Silteme — creator-commerce hub for Kazakhstan

> *Сілтеме* (kaz.) — "link". One link in bio that **sells**: a fast public page for Instagram / TikTok / Telegram sellers and bloggers in Kazakhstan, with links, digital products, paid consultations (booking), email/phone capture, Kaspi-friendly checkout and Telegram order notifications.

**Track:** B #19 — Linktree / Stan Store (Creator Commerce Hub)
**Wedge:** localized KZ/CIS edition: KZ/RU UI, ₸ prices, Kaspi-first payment flow, orders delivered to the seller's Telegram (where KZ sellers already work), WhatsApp/Telegram contact buttons.

| Env | URL |
| --- | --- |
| Prod (public pages + app) | `https://silteme.kz` *(TBD — domain not bought yet)* |
| API | `https://api.silteme.kz` |
| Dev (phone-triggered deploys) | `https://dev.silteme.kz` |
| Observability | `https://obs.silteme.kz` (protected) |

## Architecture (short)

```mermaid
flowchart LR
  V[Visitor] -->|GET /@handle| CDN[Cloudflare CDN/WAF]
  CDN --> ING[NGINX Ingress]
  ING --> WEB[Next.js web<br/>ISR public pages]
  ING --> API[Fastify API<br/>OpenAPI 3.1]
  WEB --> API
  API --> PGB[PgBouncer] --> PG[(PostgreSQL)]
  API --> R[(Redis<br/>cache + BullMQ)]
  R --> WK[Worker]
  WK --> STRIPE[Stripe / Kaspi link]
  WK --> TG[Telegram Bot API]
  WK --> RS[Resend email]
  WK --> AI[Gemini: AI profile builder]
  API & WEB & WK -.OTel.-> COL[OTel Collector] --> LGTM[Grafana LGTM]
```

Full detail: [`docs/specs/ARCHITECTURE.md`](docs/specs/ARCHITECTURE.md).

## Repository map

| Path | What |
| --- | --- |
| `docs/product/` | gstack outputs, Mom Test script/log/synthesis, validation proofs, unit economics, `CHANGELOG.md` |
| `docs/specs/` | `PRD.md`, `ARCHITECTURE.md`, `DATA_MODEL.md`, `ACCEPTANCE.md`, `openapi.yaml` (single source of truth) |
| `docs/adr/` | Architecture Decision Records |
| `docs/agents/` | Skills inventory, orchestrator graph, run traces, `$/feature` FinOps |
| `docs/load-testing/` | Load plan + `REPORT.md` (1K → 100K) |
| `docs/infra/` | TLS/DNS proof, backup-restore drill, postmortems, runbooks, FinOps |
| `apps/web` | Next.js (public pages + creator dashboard) |
| `apps/api` | Fastify + Drizzle API implementing `openapi.yaml` |
| `apps/worker` | BullMQ worker (payments webhooks, Telegram, email, AI) |
| `packages/api-client` | Typed client generated from `openapi.yaml` |
| `orchestrator/` | Multi-agent graph runner (Intake → PM → Eng → Dev → QA → Deploy) |
| `load-testing/` | k6 + k6/browser simulation suite (configurable by tier) |
| `infra/` | Terraform, Helm/Kustomize, OTel collector config |
| `.agents/skills/` | Custom team skills |
| `presentation/` | Defense deck + product/dev/infra info sheets |

## Quickstart (local)

```bash
cp .env.example .env          # never commit .env
docker compose up -d postgres redis
pnpm install
pnpm gen:api                  # openapi.yaml -> packages/api-client
pnpm dev                      # web :3000, api :4000, worker
```

## Workflow rules

* Repo: https://github.com/Kulynym/WEB-FRONT · backlog: [docs/ISSUES_BACKLOG.md](docs/ISSUES_BACKLOG.md) (issues #1–#36)
* **Every change starts from a labeled GitHub Issue.** PRs must say `Closes #N`. No issue = does not count.
* No direct pushes to `main`. Branch `type/N-short-name`, PR, CI green, review.
* Agents follow [`AGENTS.md`](AGENTS.md).

## Team

| Role | Member |
| --- | --- |
| Product & Growth Lead | TBD |
| AI & Agent Systems Engineer | TBD |
| Full-Stack & API Lead | TBD |
| Platform, SRE & Load Lead | TBD |
