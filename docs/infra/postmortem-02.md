# Postmortem 02: game day, card-payment provider down (local)

| | |
| --- | --- |
| Date | 2026-12-17, 14:12–14:27 UTC (three runs: before, breaker fix only, both fixes) |
| Type | **Planned game day**, blameless. Not a production incident |
| Environment | Local single machine: PostgreSQL 16.6 + built API in `EXTERNAL_APIS_MODE=live`, Stripe replaced by [`infra/drills/fake-stripe.mjs`](../../infra/drills/fake-stripe.mjs) via `STRIPE_API_BASE`. The real `LiveStripe` client, its timeout/retry/breaker policy and the checkout fallback run unchanged. **Not EKS** |
| Traffic | `chaos-probe.mjs --payment stripe --write-timeout 30000`: 20 req/s, 80 % page reads, 20 % card checkouts; client waits up to 30 s so the real buyer wait is measured |
| Script | [`infra/drills/game-day-2-local.sh`](../../infra/drills/game-day-2-local.sh) |
| Evidence | `evidence/game-day-2-2026-12-17-{before-fix,fix1-breaker-only,after-fix}/` |

## Hypothesis (AC-3.6)
If Stripe fails, buyers get no 5xx and a quick `409` with `fallback: ["kaspi"]`; the breaker opens; card payments come back by themselves once Stripe recovers.

| # | Fault (t = 20 s → 50 s) |
| --- | --- |
| E3 | Stripe answers **503** |
| E4 | Stripe **black hole**: accepts the TCP connection, never answers |

## Results
| | Before | Fix 1 (breaker) | Fix 1 + 2 (policy) |
| --- | --- | --- | --- |
| 5xx to buyers | 0 | 0 | 0 |
| Page reads failed | 0 | 0 | 0 |
| E3: card payments back after Stripe recovers | ❌ **never** (still 409 at t = 99 s, and through all of E4) | ✅ t = 51 s | ✅ t = 50 s |
| E3: calls sent to the failing Stripe | 24 | 24 | **6** |
| E4: longest buyer wait before the Kaspi fallback | not measurable (stuck open) | ❌ **20.6 s** | ✅ **5.2 s** |
| E4: calls sent into the black hole | — | 253 | **38** |
| E4: card payments back after recovery | — | t = 75 s (re-opened by late failures) | t = 55 s |

## Root causes
1. **Breaker never half-opened.** `checkout()` checks `stripe.policy.isOpen()` and goes straight to the Kaspi fallback without calling Stripe. In cockatiel, an open breaker only moves to half-open on the next `execute()` after `halfOpenAfter`. No call → no trial → **card payments off until the pod restarts.** No alert would fire either: buyers got a valid 409, not a 5xx.
2. **Retry budget sized for a background job, not a waiting buyer.** `timeout 5 s × 4 attempts` + backoff = 20.6 s; retries also multiplied the load on a sick provider (253 hung calls).

## Fixes (this PR)
| Fix | Where | Test |
| --- | --- | --- |
| `isOpen()` returns false once `halfOpenAfter` has passed, so the next checkout is the trial call | `apps/api/src/lib/resilience.ts` | `test/unit/integrations.test.ts` "lets a trial call through after halfOpenAfter…" (failed before the fix) |
| Stripe policy: 2.5 s timeout, 1 retry, breaker after 3 failures | `apps/api/src/integrations/stripe.ts` | the drill (E4 numbers above) |
| `STRIPE_API_BASE` (default `https://api.stripe.com`) so drills and stripe-mock can target a fake | `config.ts`, `integrations/index.ts` | drill |

## Action items (open)
| # | Action | Issue |
| --- | --- | --- |
| 1 | Alert on `silteme_circuit_breaker_open{upstream="stripe"}` lasting > 5 min (a stuck breaker is silent to 5xx alerts) | #31 |
| 2 | Same drill for Telegram notifications (needs Redis/BullMQ locally or the cluster): orders must still be created and the notification delivered after recovery | #34 |
| 3 | Web checkout: on the 409 fallback, switch the form to Kaspi in one tap (today the buyer sees the message and must pick Kaspi) | new |
