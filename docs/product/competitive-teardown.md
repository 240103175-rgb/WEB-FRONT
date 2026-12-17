# Competitive teardown

**Checked:** 2026-12-17.
- **Linktree and Stan Store prices:** taken from third-party pricing write-ups dated Oct–Nov 2026, which quote each
  vendor's pricing page.
- **Taplink prices:** taken from a 2026 review (brandID, which competes with Taplink).
- These must be re-checked on the vendors' own sites before the defense. Sources are listed at the bottom.
- Rows marked *unverified* are our reading of the product. Nobody has checked them in a live account yet.

| | Taplink | Linktree | Stan Store | Silteme (V1 on `main`) |
| --- | --- | --- | --- | --- |
| Pricing | Basic free; Pro ≈ $3/mo, Business ≈ $6/mo. Billed for ≥ 3 months, no monthly plan | Free; Starter $9/mo; Pro $17/mo; Premium $35/mo (annual: $7 / $14 / $30) | Creator $29/mo; Creator Pro $99/mo. 14-day trial, no free plan | Free / 2 490 ₸ / 6 990 ₸ (hypothesis; tiers not enforced in V1, see [ceo-review.md](ceo-review.md) F-1) |
| Platform fee on sales | 0 % | Free/Starter: third-party guides report 12 % / 9 % (Linktree doesn't publish them); Pro/Premium 0 %; $0.25 per payout | 0 % (Stripe/PayPal fees apply; cash-out 0.25 % + $0.25) | 0 %. We never hold funds (ADR-0003): Kaspi goes straight to the seller, and Stripe goes to the seller's own account |
| Payments a KZ seller actually uses | "60+ payment providers" per its FAQ; whether Kaspi is among them is *unverified* | Stripe/PayPal via Linktree commerce | Stripe, PayPal | **Kaspi Gold transfer + "I paid" + seller confirm in Telegram**, Stripe card fallback |
| Where orders land | Built-in CRM (Business) + email | Linktree dashboard / email | Stan dashboard / email | **Seller's Telegram**, with inline Confirm / Shipped buttons (F4) |
| Kazakh UI and ₸ | RU UI exists, but Kazakh is *unverified* | EN-first | EN only | KK + RU (EN optional), integer-tiyn ₸ formatting, Asia/Almaty slots |
| Onboarding friction (time to a published page) | *unverified*; template-based | *unverified*; template-based | *unverified*; 14-day trial requires card setup for payouts | target < 2 min: Telegram login + AI KK/RU draft (#20 eval-gated) |
| Retention hooks | Pages, CRM | Analytics, Linktree "Shops" | Courses, email, upsells | Orders + click/UTM attribution in Telegram + dashboard; referral badge (reward not implemented yet, CEO F-2) |
| Unit economics note | Low ARPU ($3–6), so it needs volume | Fee-on-free-tier model | High ARPU ($29–99), creator-economy US | Low ARPU in ₸, so infra cost per user must stay in cents. See [unit-economics.md](unit-economics.md) |

## Takeaways (kill or keep)
1. **Price is not the wedge.** Taplink is already cheaper than our Pro. If CusDev shows sellers are happy with Taplink
   and manual Kaspi, the PRD kill criterion 3 fires: we drop the checkout wedge.
2. **The wedge is the workflow.** Kaspi transfer → seller confirm → order state lives where the seller already works
   (Telegram). None of the three competitors publishes a Kaspi + Telegram order flow. This must be confirmed in
   interviews (H2), not assumed.
3. **Stan's model (0 % fee, high subscription) does not translate to KZ micro-sellers.** That supports a free tier plus a
   cheap Pro.

## Still to do (people)
- Screenshots of each competitor's checkout on a phone, plus a timed sign-up (onboarding friction row).
- 1–3★ review quotes for pain mining (validation method 4, optional).

## Sources
- Linktree: [elev8or, "Linktree Pricing 2026"](https://www.elev8or.io/blog/bio/linktree-pricing) (prices read from linktree.com/pricing on 2026-11-01)
- Stan Store: [checkoutpage, "Stan Store pricing: what you actually pay in 2026"](https://checkoutpage.com/blog/stan-store-pricing) (2026-10-31)
- Taplink: [brandID review (RU), updated 2026-10-21](https://brandid.app/ru/reviews/taplink/). The author is a competitor, so re-check on taplink.at
