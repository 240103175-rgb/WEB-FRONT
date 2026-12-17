# Silteme — Product Info Sheet

> **Track:** B #19 — Linktree / Stan Store (Creator Commerce Hub)  
> **One-liner:** *Сілтеме* (kaz. "link") — a Kazakhstan-localized link-in-bio that **sells**: fast public storefront (`silteme.kz/@handle`) with KK/RU UI, ₸ pricing, Kaspi-first checkout + Stripe fallback, and Telegram seller order management.

---

## 1. Problem & Hypotheses

Kazakhstan Instagram and TikTok micro-sellers run storefronts manually inside Direct Messages. Four concrete hypotheses guide product validation (`docs/specs/PRD.md`):

| ID | Hypothesis | Core Friction |
| --- | --- | --- |
| **H1** | **DM overload** | Sellers repeatedly answer *"қанша тұрады? / цена? / как заказать?"* and drop orders in chat threads. |
| **H2** | **Kaspi transfer friction** | Buyers transfer to a phone number and send screenshots; sellers reconcile payments by hand and make fulfillment errors. |
| **H3** | **Global tools miss KZ** | Taplink, Linktree, and Stan Store lack native Kazakh UI, ₸ formatting (`2 490 ₸`), Kaspi Gold/QR flow, and Telegram-first order workflows. |
| **H4** | **Zero attribution** | Sellers cannot tell which Reels, Story, or bio link actually generated paid orders. |

**Upfront Kill / Pivot Discipline:**
- `< 6 / 15` Mom Test interviewees describe a concrete recent H1/H2 incident → pivot ICP to experts/coaches (digital guides + consultations).
- `0` real commitments (pilot, intro, or deposit) after 15 interviews → pivot wedge.
- Sellers spend `0 ₸` and `< 1h/week` managing Taplink + manual Kaspi → drop checkout wedge and focus on page + attribution.

---

## 2. Target Customers (ICP)

1. **Primary ICP:** Kazakhstan Instagram micro-sellers (handmade, cosmetics, bakeries/bento cakes, apparel) with **1K–50K followers** and **5–100 orders/month**, currently selling via Instagram DM + Kaspi transfer.
2. **Secondary ICP:** Independent experts, tutors, and bloggers selling **digital guides (PDF)** and **paid consultations (booking in `Asia/Almaty`)**.

---

## 3. Product Scope (V1 — "10-Star Core Workflow")

> A seller signs in with Telegram, generates a bilingual KK/RU draft with Gemini in under 60 seconds, adds products in ₸, places `silteme.kz/@handle` in Instagram bio, and receives structured Kaspi/Stripe orders with inline **[Confirm payment]** / **[Shipped]** buttons directly in Telegram.

| Feature | Capability Implemented in Code | Pain Addressed |
| --- | --- | --- |
| **F1 Public Storefront** | `/@handle` Next.js ISR page, KK/RU/EN toggle, `2 490 ₸` integer-tiyn formatting, WhatsApp/Telegram/Instagram buttons, 4 themes | H1, H3 |
| **F2 Creator Dashboard** | Live mobile phone preview, profile & Kaspi Gold `+7...` setup, link & product drag/reorder, presigned S3/local uploads (JPEG/PNG/WebP/PDF) | H3 |
| **F3 Checkout (Kaspi + Stripe)** | Mobile bottom-sheet checkout, Kaspi QR/link + copyable Gold number + 6-char reference (`SLT-4K9Q`) + Stripe card checkout with automatic Kaspi fallback | H2 |
| **F4 Telegram Seller Bot** | Instant order notifications with masked phone + inline confirm/fulfill buttons; dashboard CRM decrypts buyer phone for one-tap WhatsApp | H1, H2 |
| **F5 Lead Capture** | Consent-validated email/phone capture with automatic Resend PDF lead magnet delivery | H1 |
| **F6 Attribution Analytics** | `sendBeacon` click/view tracking buffered in Redis Stream, daily rollups by UTM source & top links/products | H4 |
| **F7 AI Profile Builder** | Paste raw Instagram bio/product list → Gemini drafts KK + RU bio and product copy; falls back to manual form if AI is down | Onboarding |
| **F8 Consultation Booking** | Weekly `Asia/Almaty` availability rules, UTC storage, DB-enforced unique slot index preventing double-booking | Secondary ICP |

**Deliberate V1 Cut List:** Custom domains, multi-seller teams, Kaspi Magazin inventory sync, video/course hosting, holding merchant funds (we are never a payment intermediary), native mobile apps, marketplace discovery.

---

## 4. Competitive Positioning & Anti-Wrapper Proof

| Capability | Taplink | Linktree | Stan Store | **Silteme** |
| --- | --- | --- | --- | --- |
| Pricing model | Paid tiers in USD/RUB | Free / USD tiers | $29–$99/mo (USD) | **Free / 2 490 ₸ / 6 990 ₸** |
| Kazakh (`kk`) + Russian (`ru`) UI | RU only | EN-first | EN only | **Native KK + RU + EN** |
| Kaspi transfer + reference + confirm | Manual link only | No | No | **Native Kaspi QR/Gold + TG confirm** |
| Order management in Telegram | No | No | No | **Inline confirm/ship + CRM WhatsApp** |
| Consultation slots (`Asia/Almaty`) | Add-on | No | Yes (USD) | **Built-in, DB double-book safe** |
| Growth loop | Powered-by link | Linktree badge | Affiliate | **`Made with Silteme` → `?ref=@handle`** |

**Anti-Wrapper Proof:** A raw LLM prompt (e.g., ChatGPT) can write an Instagram bio, but cannot host a sub-150ms edge-cached storefront, enforce idempotent Stripe/Kaspi order state machines, prevent consultation double-booking at the database layer, deliver signed short-lived digital PDF links, push inline Telegram seller actions, or track UTM-to-order revenue attribution.

---

## 5. Pricing, Growth Loop & Unit Economics Model

- **Free (0 ₸):** Published page, 5 links, 3 products, `Made with Silteme` viral badge.
- **Pro (2 490 ₸/mo ≈ $5.00):** Unlimited products, Telegram order flow, UTM attribution, no badge.
- **Business (6 990 ₸/mo ≈ $14.00):** Consultation booking, lead magnets, unlimited AI builder, exports.
- **Growth Loop:** Every free storefront links `"Made with Silteme — create yours"` with `?ref=@handle` (persisted in DB `referrals` table on signup) → referrer earns 1 free Pro month.
- **Projected Unit Economics (estimate pending live cluster bills, assuming 10% paid mix → blended ARPU ~$0.65/active user/mo):**

| Scale (Active Creators) | Est. Cloud Infra | Est. Gemini LLM + Resend | Est. Cost / Active User | Blended ARPU | Est. Gross Margin |
| --- | --- | --- | --- | --- | --- |
| **1K** | ~$45/mo | ~$8/mo | ~$0.053 | ~$0.65 | ~92% |
| **10K** | ~$180/mo | ~$65/mo | ~$0.025 | ~$0.65 | ~96% |
| **100K** | ~$950/mo | ~$520/mo | ~$0.015 | ~$0.65 | ~98% |

*Stripe processing fees are paid directly on the seller's Stripe account; Kaspi transfers incur 0% Silteme platform fee.*

---

## 6. Validation Status (Honest Tracker)

| Validation Artifact | Status | Evidence / Next Step |
| --- | --- | --- |
| PRD, ICP, Kill/Pivot criteria, Mom Test script | **Ready** | `docs/specs/PRD.md`, `docs/product/cusdev-script.md` |
| Fake-door Reserve-Pro page (`/@silteme`, 990 ₸ deposit) | **Implemented in app** | Seeded in `apps/api/src/scripts/seed.ts`; needs live `.kz` domain traffic |
| 15 Mom Test interviews & synthesis (`#3`, `#4`) | **Pending field execution** | Must be conducted with real KZ Instagram sellers (never fabricated) |
| 100 cold DMs + 5-seller concierge pilot (`#6`) | **Pending field execution** | Planned immediately upon domain/dev deployment |
| Live competitor price verification (`#7`) | **Pending final check** | Verify current Taplink/Linktree/Stan tier screenshots with dates |
