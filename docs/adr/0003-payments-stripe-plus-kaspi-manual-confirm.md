# ADR-0003: Payments — Stripe Checkout + Kaspi manual confirmation

* Status: Proposed · 2026-12-15 (revisit after CusDev + Kaspi API check)

## Context
KZ buyers pay mostly via Kaspi. A public self-serve Kaspi Pay merchant API for micro-sellers is not reliably available to us in the timeframe. Stripe gives a real, signed webhook flow needed for the "3 external APIs" requirement.

## Decision
* Card: Stripe Checkout (test mode in dev, test/live in prod), webhook-driven `paid`.
* Kaspi: we never hold funds. Show the seller's own Kaspi pay link/QR + a short order reference; buyer taps "I paid" → `awaiting_confirmation`; seller confirms via Telegram inline button. Orders auto-expire after 24 h.
* Later option: KZ aggregator (e.g. ioka / Freedom Pay) behind the same `PaymentProvider` interface.

## Consequences
+ Works today for every Kaspi seller, zero KYC for us.
− Kaspi confirmation is manual (that is the status quo for sellers, but now structured and matched by reference code).
