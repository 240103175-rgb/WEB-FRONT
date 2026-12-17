# gstack: /plan-eng-review

**Skill:** gstack `plan-eng-review` ([vendored](../../.agents/skills/vendor/gstack-plan-eng-review/SKILL.md)). This is
the **second** use. The first was on the orchestrator: [orchestrator-eng-review.md](../agents/reviews/orchestrator-eng-review.md).
**Target:** the V1 architecture on `main` (`4c45cbd`): [ARCHITECTURE.md](../specs/ARCHITECTURE.md), `apps/api`,
`apps/web` and `infra/k8s`.
**Run:** 2026-12-17, runner profile (unattended), by the Claude Code agent, issue #2. Degraded mode: no gstack
binaries, so reality rows were worked by hand and there was no review log.

## Scope challenge
- **What already solves it:**
  - Next ISR plus Redis for the read path.
  - Postgres constraints for the money invariants.
  - BullMQ for every external call.
  - RDS Proxy for pooling.
  - Nothing is hand-rolled that a managed piece already does.
- **Minimum change:** none required. This review targets risk, not scope.
- **Result:** scope accepted.

```
REALITY: premise-table     pass     invariants 1–5 in AGENTS.md each map to code + test (orderState.test.ts, slots.test.ts, int suite 42)
REALITY: already-done      pass     cache invalidation is called after 9/9 public-visible writes in me.ts (lines 235–386); availability bumps slotsgen (me.ts:413)
REALITY: surface-check     finding  ISR revalidation failure is swallowed silently: `void ctx.revalidateWeb(h).catch(() => undefined)`  apps/api/src/services/pages.ts:114
REALITY: binding-decisions pass     ADR-0002 (cache-first public page) and ADR-0003 (Kaspi manual confirm) hold
REALITY: numbers           finding  pool math not load-verified: prod api max 30 pods × DB_POOL_MAX 10 + worker 8 × 10 = 380 client conns into RDS Proxy on db.t4g.medium  infra/k8s/silteme/values-prod.yaml:9, apps/api/src/db/client.ts:44
REALITY: deferred-asks     pass     #33 owns the load-verified numbers
REALITY: pr-count          pass     review only; one fix PR proposed (E-1)
```

## 1. Architecture
```
 IG bio ─► Cloudflare (s-maxage 60) ─► ingress-nginx ─► web (ISR, tag page:{handle})
                                                     └► api ─► Redis page:{handle}:{v} ─(miss)─► Postgres (RDS Proxy)
 creator write ─► api ─► UPDATE pages.version+1 ─► DEL cache ─► POST web /api/revalidate (2 s timeout, fire-and-forget)
 checkout ─► api (Idempotency-Key) ─► orders(pending) ─► BullMQ ─► worker ─► Telegram / Resend / Stripe
```
There are two layers of public cache: the Redis versioned key and Next ISR. The Redis layer is invalidated
synchronously. The ISR layer is invalidated by a best-effort HTTP call, and its fallback is `revalidate = 60`
(`app/p/[handle]/page.tsx:12`), so the worst case is 60 s of staleness.

**Red flags screened**
| # | Flag | Finding | Disposition |
| --- | --- | --- | --- |
| 1 | Silent failure | **E-1:** a failed ISR revalidation is swallowed with no log or metric. Invariant #4 ("must trigger ISR revalidation") can fail without anyone knowing. The bound is 60 s | **Fix proposed:** log `revalidate_failed` (handle hash only) and count it in a metric. Alert if the count exceeds 1 % of writes |
| 2 | Unverified capacity | **E-2:** 380 possible client connections against the RDS Proxy. The proxy multiplexes, and `prepare: false` avoids pinning, but nothing has measured it | **Deferred to #33:** run the 25K and 50K tiers and read `DatabaseConnectionsCurrentlySessionPinned` |
| 3 | Cache stampede | On a version bump every edge and pod misses at once for a viral page | Accepted. Cloudflare plus ISR serve stale-while-revalidate, so the origin sees ~1 rebuild per pod |
| 4–8 | — | No issues found | — |

## 2. Code quality
- The complexity ceiling is 15 and is enforced in CI. knip runs in CI. The money paths have no `any`.
- No issues found.

## 3. Tests
```
 public read path ── unit (cache keys) ── int (cache hit = 0 DB reads, AC-1.2) ── e2e storefront
 checkout ── unit orderState ── int idempotency + double confirm ── contract (openapi) ── e2e checkout
 booking ── unit slots ── int unique slot index (double sell → 409)
 AI draft ── unit sanitizer ── golden eval 30 cases (#20)
 revalidate failure ── ✗ no test (E-1)
```
- **Gap:** no test asserts that a revalidation failure is visible. This is added together with the E-1 fix.

## 4. Performance
- p95 < 150 ms on a cache hit is plausible by design: one Redis GET, or a CDN hit. It is **not measured**, so it is
  tracked in #33.
- The 30 s TTL on the slots cache bounds AC-8.1 (a booked slot disappears for other visitors within 30 s).

## Failure modes registry
```
  CODEPATH              | FAILURE MODE             | RESCUED? | TEST? | USER SEES?            | LOGGED?
  ----------------------|--------------------------|----------|-------|-----------------------|--------
  invalidatePage → ISR  | web unreachable / 2 s TO | Y (60 s) | N     | stale page ≤ 60 s     | N  ← E-1
  checkout → Telegram   | Telegram 5xx             | Y queue  | Y     | order created         | Y
  Stripe webhook        | bad signature            | Y 400    | Y     | n/a                   | Y
  expire_orders job     | worker down              | Y (next) | Y     | pending longer        | Y
```
No row is RESCUED=N, TEST=N and Silent at the same time, so there are **no critical gaps**. E-1 is the closest.

## Completion summary
- **Findings:** 2. E-1 has a fix proposed. E-2 is deferred to the load tiers (#33).
- **Status:** `issues_open` until E-1 ships.

## What we cut or changed because of this review
| Pushback | Decision | Spec diff / issue |
| --- | --- | --- |
| Silent ISR revalidation failure (E-1) | Log and count it, and add a test | follow-up PR, refs #12 |
| RDS Proxy connection math not verified (E-2) | Verify in the load tiers | #33 |
| Temporal or Kafka for orders? | Not adopted. BullMQ plus DB constraints already give exactly-once state transitions at this scale | — |
