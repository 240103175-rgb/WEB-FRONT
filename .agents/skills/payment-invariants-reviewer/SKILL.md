---
name: payment-invariants-reviewer
description: Use when reviewing or writing any change to orders, payments, bookings, webhooks, stock or digital downloads (apps/api/src/services/orders.ts, domain/orderState.ts, routes/webhooks.ts, routes/public.ts checkout, drizzle migrations). Checks the five money/booking invariants from AGENTS.md and demands a test for each one touched.
---

# Payment invariants reviewer

Money bugs are silent. This skill turns the AGENTS.md domain invariants into a review gate.

## Step 1: automated scan of the diff
```
node .agents/skills/payment-invariants-reviewer/scripts/scan.mjs [base-ref]   # default base: origin/main
```
It flags added lines that commonly break invariants. Treat every hit as a question to answer in the review, not as an automatic failure.

## Step 2: manual checklist (answer each one with file:line evidence)

| # | Invariant | Where it lives | Proof required |
|---|-----------|----------------|----------------|
| I1 | `paid` only from a verified Stripe webhook or a seller Kaspi confirm, never from a client redirect or the buyer's "I paid" | `domain/orderState.ts` `nextStatus`, `routes/webhooks.ts`, `routes/me.ts` transition | unit test in `orderState.test.ts`; the buyer's mark-paid ends in `awaiting_confirmation` |
| I2 | One provider event = at most one transition | unique `payment_events(provider, provider_event_id)`, compare-and-set `UPDATE … WHERE status = $from` | integration test that replays the same webhook twice |
| I3 | A slot cannot be sold twice | partial unique index `bookings_slot_uq … WHERE status <> 'cancelled'`; 23505 → 409 | concurrent checkout test (two parallel requests, exactly one 201) |
| I4 | Public reads never hit Postgres on a cache hit; writes invalidate `page:{handle}` and ISR | `services/pages.ts` `invalidatePage` | `queryCount()` stays flat on the second read; a write bumps the version |
| I5 | Download URLs are signed, short-lived and only for `paid`/`fulfilled` | `signedDownloadUrl` | test: pending order → no URL; expired signature → 403 |

Also check:
- **Money**: integer tiyn only (`amount_minor`). No `parseFloat`, no `* 100` on user input without `Math.round`, no float sums.
- **Idempotency**: every retried mutation (checkout, transition, leads) reads `Idempotency-Key`; the same key with a different body → 422.
- **Stock**: decrement is a guarded SQL `UPDATE … SET stock = stock - $n WHERE stock >= $n`; stock comes back on cancel or expire.
- **Expiry**: `ORDER_TTL_MS` (stripe 30 min, kaspi 24 h); the expire job is compare-and-set and releases bookings.
- **Webhooks**: signature or secret verified **before** JSON parsing (raw body).
- **PII**: no phone or email in logs or Telegram messages unless masked (`maskPhone`).
- **Degradation**: a Stripe outage → 409 with `fallback: ['kaspi']`, never 500; a notification failure never fails the order.

## Step 3: verdict
```
Payment invariants: <APPROVE|REQUEST_CHANGES>
I1 … I5: <ok|n/a|VIOLATION file:line>
Missing tests: [...]
```
A change that touches an invariant with no test for it is REQUEST_CHANGES, even if the code looks right.
