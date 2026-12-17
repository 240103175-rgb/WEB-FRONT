# Fake-door: "Reserve Pro for 990 ₸" (validation method #2, #5)

**Status:** built, **not launched**. Numbers below stay empty until real traffic arrives. Do not fill them with estimates.

## How it works (already in the code)
1. The landing page (`apps/web/components/Landing.tsx`) shows Free / Pro 2 490 ₸ / Business 6 990 ₸.
2. "Reserve Pro" links to `/@silteme?utm_source=landing&utm_medium=pricing&utm_campaign=reserve_pro`.
3. `@silteme` is a real Silteme storefront, seeded by `seedSiltemeFakeDoor()` in `apps/api/src/scripts/seed.ts`. It has one product, *Pro early access (депозит)*, priced at 990 ₸ and payable by Kaspi or Stripe. The deposit counts toward the first month.
4. So intent is measured as **paid orders**, not email sign-ups. That makes it a willingness-to-pay test, not a curiosity test.

## Launch checklist (owner: Growth)
- [ ] Prod is live on our own domain (see #26: `silteme.kz` belongs to someone else).
- [ ] The `@silteme` page has a **real** Kaspi pay link and recipient, and Stripe is in live mode. A test order has been paid and refunded.
- [ ] A refund policy line is on the page: "if Pro does not launch by <date>, full refund in 3 days".
- [ ] Traffic sources are tagged: `utm_source` = `ig_reels` | `ig_dm` | `tg_chat` | `landing`.
- [ ] The test runs for ≥ 7 days or ≥ 300 landing visitors, whichever comes later.

## Funnel (fill from the `@silteme` dashboard → Analytics, period = test window)
| Step | Metric | Source in app | Value |
| --- | --- | --- | --- |
| 1 | Landing visitors | web analytics / `utm_source=landing` views | |
| 2 | Clicked "Reserve Pro" | `@silteme` views with `utm_campaign=reserve_pro` | |
| 3 | Opened checkout | `click` events on the product | |
| 4 | **Paid 990 ₸** | orders with status `paid` (Kaspi confirmed or Stripe webhook) | |
| 5 | Refund requests | orders refunded | |

**Decision rule** (set before launch, from PRD §1): step 4 / step 1 ≥ **2 %** and ≥ **5 paid deposits** → WTP is confirmed. Below 0.5 % → re-price or kill Pro.

## Evidence to attach
- Screenshots of the analytics summary and the order list, with buyer data blurred.
- The CSV export of orders (`GET /v1/me/orders`), with PII removed.
