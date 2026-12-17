# Silteme — Development & AI Pipeline Info Sheet

> **Repository:** [`Kulynym/WEB-FRONT`](https://github.com/Kulynym/WEB-FRONT) · **Runtime:** TypeScript strict, ESM, Node.js 22, pnpm workspaces  
> **Architecture Standard:** OpenAPI 3.1 contract-first (`docs/specs/openapi.yaml`), zero drift, strict folder boundaries (`AGENTS.md`).

---

## 1. Monorepo Architecture & Boundaries

| Workspace | Stack | Permitted Imports | Enforced Prohibition |
| --- | --- | --- | --- |
| `apps/web` | Next.js 15 App Router, React 19, Tailwind v4, Radix/Vaul | `packages/api-client` | Never touches DB, Redis, or secrets |
| `apps/api` | Fastify 5, Drizzle ORM, PostgreSQL 16 (PGlite in tests), Zod, `cockatiel` | Own `src/`, `packages/*` | No synchronous 3rd-party calls in request path (except Stripe session creation) |
| `apps/worker` | BullMQ worker (Telegram, Resend, click flush, order expiry) | `@silteme/api` exports | Never serves HTTP |
| `packages/api-client` | Generated via `openapi-typescript` from `docs/specs/openapi.yaml` | Generated types | Checked by `pnpm check:drift` |
| `orchestrator/` | Durable state-graph AI delivery runner + Read-only AI On-Call Responder | Read-only repo/CLI ports | Refuses `main`/`master`/`prod` branch ops & secret commits |

---

## 2. Spec-First Discipline & Domain Invariants

Every API change updates `docs/specs/openapi.yaml` **first**, regenerates `packages/api-client/src/schema.ts` (`pnpm gen:api`), and passes both `pnpm test:contract` (36 operation/status pairs validated with AJV against the live Fastify app) and `.agents/skills/contract-drift-auditor` (**32 spec ops = 32 API handlers**).

**Five Non-Negotiable Domain Invariants (tested on every PR):**
1. **I1 — Order State Machine:** `pending → paid → fulfilled` or `pending → awaiting_confirmation → paid` (Kaspi). `paid` transitions occur **only** via a signature-verified Stripe webhook or authenticated seller `confirm_payment` — never from a buyer redirect or client request (compare-and-set DB update).
2. **I2 — Payment & Webhook Idempotency:** Mutating endpoints require `Idempotency-Key` (stored with request hash, 24h TTL). `payment_events` has a unique `(provider, provider_event_id)` constraint so duplicate Stripe deliveries never double-transition.
3. **I3 — Zero Double-Booking:** Consultation slots are protected by a PostgreSQL partial unique index `bookings(product_id, slot_start) WHERE status <> 'cancelled'`. Concurrent bookings yield exactly one `201` and one `409`.
4. **I4 — Cache-First Public Storefront:** `GET /v1/public/pages/:handle` reads Redis `page:{handle}:v{version}` first (0 Postgres queries on hit, verified in integration tests). Any seller write bumps `pages.version`, deletes Redis keys, and triggers Next.js `revalidateTag`.
5. **I5 — Short-Lived Signed Digital Downloads & Zero-PII Logs:** Digital files are uploaded to private S3/local paths scoped by `creatorId` (IDOR-checked) and issued via short-lived signed URLs only when `order.status ∈ {paid, fulfilled}`. Money is stored as integer **tiyn** (`bigint`, KZT × 100); buyer phone/email are encrypted with **AES-256-GCM** and redacted from all structured JSON logs.

---

## 3. External API Resilience Matrix

All external integrations (`apps/api/src/integrations/`) are wrapped in named `cockatiel` policies (`timeout → exponential backoff + jitter → consecutive circuit breaker`) and wrapped in OTel client spans (`external.<name>`):

| Upstream | Timeout | Retry Policy | Circuit Breaker & Graceful Degradation |
| --- | --- | --- | --- |
| **Stripe** | 5 s | 3× exp + jitter (`Idempotency-Key`) | Breaker open → card option hidden on storefront; Kaspi checkout continues (0 buyer 5xx, AC-3.6) |
| **Telegram Bot** | 5 s | BullMQ 5× exp backoff | Notifications queue in Redis; orders remain visible in creator dashboard CRM |
| **Resend** | 5 s | BullMQ 5× exp backoff | Lead/order persisted immediately; receipt/PDF email retried asynchronously |
| **Gemini** | 15 s | 1× | Breaker/outage → `503` RFC 7807 Problem JSON; dashboard falls back to manual form |
| **S3 / R2** | 5 s | SigV4 presigned URLs | Enforces MIME (`jpeg/png/webp` ≤ 5 MB, `pdf` ≤ 20 MB); local-disk mock when `S3_BUCKET` unset |

Setting `EXTERNAL_APIS_MODE=mock` swaps every external dependency for deterministic local fakes for CI, Playwright E2E, and k6 load testing.

---

## 4. AI Delivery Pipeline, Orchestrator & Custom Skills

### Durable State-Graph Orchestrator (`orchestrator/`)
```
Request (CLI / Telegram) → 1. Intake (read-only necessity validator)
  → 2. PM (labeled GitHub issue + spec in isolated git worktree)
  → 3. Eng Review (read-only) → 4. Dev (Claude Code, tool allow-list, TDD for bugs)
  → 5. QA (lint, typecheck, unit, int, contract, drift, E2E + read-only Red-Team agent)
  ──[fail, ≤ 3 loops]──► back to Dev  |  [>3 loops or >400k tok / $3] ──► Escalate to human
  ──[pass]──► 6. Deploy Dev (push feature branch, evidence PR, preview URL)
  → Human Approval Gate (PR must be merged by human) → 7. Deploy Prod (`main` only)
```
- **Durability & Crash Safety:** Atomic `state.json` (tmp + rename) + append-only `events.jsonl`; side effects recorded immediately so crash retries never duplicate issues or PRs.
- **FinOps Accounting:** `orch report` calculates `$/feature`, charging rejected/escalated spend to shipped features. *(Honest note: tested with 17 automated tests + `--dry-run`; first live Claude Code + `gh` run pending cluster dev workflow `#29`.)*

### Skills Ecosystem (`docs/agents/SKILLS_INVENTORY.md`)
- **13 Vendored Open-Source Skills (GitHub):** 10 `garrytan/gstack` skills (`office-hours`, `plan-ceo/design/eng-review`, `review`, `qa`, `ci-audit`, `complexity-killer`, `test-audit`, `document-release`) + 3 `anthropics/skills` (`webapp-testing`, `frontend-design`, `skill-creator`). `plan-eng-review` was executed on `#24` (`docs/agents/reviews/orchestrator-eng-review.md`).
- **3 Custom Runnable Skills (`.agents/skills/`):**
  1. `contract-drift-auditor` — static AST/route audit vs `openapi.yaml` (used on `#44`, caught 2 undocumented mock routes; 32/32 passing).
  2. `payment-invariants-reviewer` — audits order state transitions, webhook signatures, and download guards (used on `#44`).
  3. `load-test-bottleneck-analyzer` — parses k6 `--summary-export` JSON, computes Little's Law `L = λW`, classifies bottlenecks without inventing numbers (integrated into `load-testing/run-tier.sh`).
- **Read-Only AI On-Call Responder (`orchestrator/src/oncall/`, `#31`):** Correlates Prometheus/Loki/Tempo + `git diff` on firing SLO alerts and sends PII-redacted evidence packets to Telegram in `< 2 min`.

---

## 5. Quality Gates & Verified Automated Test Suite

Anti-slop ESLint ceiling enforced across the monorepo: `complexity ≤ 15`, `max-depth ≤ 4`, `@typescript-eslint/no-explicit-any: error`, `no-console` (structured logging only), Prettier formatting, and `knip` dead-code check.

| Suite | Command | Verified Scope | Count |
| --- | --- | --- | --- |
| API Unit | `pnpm --filter @silteme/api test` | Money/tiyn, crypto, slots, order state machine, resilience, OTel/LGTM | **32 tests** |
| API Integration | `pnpm test:int` | Public page caching, checkout (Kaspi/Stripe/409 race/degradation), seller tools, S3 uploads, OTel `trace_id` | **42 tests** |
| API Contract | `pnpm test:contract` | AJV validation of live Fastify responses against `openapi.yaml` | **3 suites (36 ops)** |
| Web Unit | `pnpm --filter @silteme/web test` | Phone formatting, uploads, KK/RU/EN i18n | **10 tests** |
| Orchestrator + On-Call | `pnpm --filter @silteme/orchestrator test` | State-graph engine, budgets, real git worktrees, read-only AI on-call + PII redaction | **23 tests** |
| Web E2E | `pnpm test:e2e` | Playwright buyer checkout, seller dashboard, seller tools | **6 specs** |
| Load Suite Self-Test | `node load-testing/test-suite.mjs` | 7 tiers Little's Law, safety guards, hybrid k6 scenarios, analyzer CLI parity | **8 assertions** |
