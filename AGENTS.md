# AGENTS.md — context harness for coding agents

Read this file fully before any task. `CLAUDE.md` points here.

## Product in one line
Silteme: a Kazakhstan-localized "link in bio that sells" (Linktree / Stan Store class). Public creator pages must be **fast and cacheable**; checkout, booking and lead capture must be **correct and idempotent**.

## Sources of truth (in priority order)
1. `docs/specs/openapi.yaml` — API contract. Change it **first**, then regenerate the client, then implement.
2. `docs/specs/DATA_MODEL.md` + migrations in `apps/api/drizzle/`.
3. `docs/specs/PRD.md` and `docs/specs/ACCEPTANCE.md`.
4. `docs/adr/*` — do not contradict an accepted ADR; write a new ADR to supersede.

## Folder boundaries
| Folder | May import from | Never |
| --- | --- | --- |
| `apps/web` | `packages/api-client` | DB, Redis, secrets |
| `apps/api` | its own `src/`, `packages/*` | call 3rd-party APIs synchronously in request path (enqueue to worker), except Stripe Checkout session creation |
| `apps/worker` | `apps/api/src/domain`, `packages/*` | serve HTTP |
| `orchestrator/` | anything read-only | push to `main` |

## Commands (exact)
```bash
pnpm install
pnpm gen:api          # regenerate typed client from openapi.yaml
pnpm lint             # eslint + prettier --check
pnpm typecheck        # tsc --noEmit across workspaces
pnpm test             # vitest unit
pnpm test:int         # integration (testcontainers: postgres, redis)
pnpm test:contract    # schemathesis / openapi response validation against api
pnpm test:e2e         # playwright
pnpm eval:ai          # AI golden-set eval (mock; --mode live with GEMINI_API_KEY)
pnpm db:migrate       # forward-only migrations
```
A task is **done** only when lint, typecheck, unit, integration, contract and relevant E2E pass.

## Conventions
* TypeScript strict, ESM, Node 22. Zod for runtime validation, generated from/aligned with OpenAPI.
* Money is integer **tiyn** (`amount_minor`, KZT ×100) + `currency`. Never floats.
* All IDs are UUIDv7. Timestamps `timestamptz`, UTC in DB, `Asia/Almaty` in UI.
* Every mutating endpoint that can be retried by a client accepts `Idempotency-Key`.
* Webhooks (Stripe, Telegram): verify signature/secret **before** parsing; store event id; process once.
* External calls: timeout (≤ 5s), retry with exponential backoff + jitter (max 3), circuit breaker; degrade gracefully (order still created, notification retried later).
* Logs: structured JSON with `trace_id`, `user_id`. **No PII** (phone, email) or secrets in logs — hash or mask.
* UI copy lives in `apps/web/messages/{kk,ru,en}.json`. Kazakh and Russian are required for every user-facing string.

## Git / issue rules
* Every change starts from a labeled GitHub Issue. Branch: `<type>/<issue>-<slug>` (e.g. `feat/12-product-checkout`).
* Commit messages: Conventional Commits + `Refs #N`. PR body: `Closes #N`, spec diff, test report, screenshots.
* Never commit `.env`, keys, tokens. Only `.env.example`. Gitleaks runs in CI.
* Never push to `main`. Never skip or delete a failing test to get green.

## Loop budget for autonomous runs
* Max 3 Dev↔QA iterations per task, max 400k tokens / $3 per run, then escalate to a human with the failing evidence.
* Bugs: write a failing regression test first, confirm it fails, then fix.

## Domain invariants (check on every PR)
1. An order moves `pending → paid → fulfilled` or `pending → expired/failed`; `paid` only from a verified webhook or a seller manual-confirm (Kaspi) — never from a client redirect.
2. One payment provider event = at most one state transition (idempotent).
3. A booking slot cannot be sold twice (unique constraint on `(product_id, slot_start)` for non-cancelled bookings).
4. Public page reads never hit Postgres on cache hit; any profile/link/product write must invalidate `page:{handle}` cache and trigger ISR revalidation.
5. A digital download URL is signed, short-lived, and only issued for `paid` orders.
