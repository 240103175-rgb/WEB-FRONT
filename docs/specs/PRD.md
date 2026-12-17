# PRD — Silteme v0.1 (draft)

| | |
| --- | --- |
| Status | **Draft** — to be revised after CusDev (`docs/product/cusdev-synthesis.md`) |
| Owner | Product & Growth Lead |
| Track | B #19 Linktree / Stan Store |
| Last update | 2026-12-15 |

## 1. Problem (hypotheses to validate)

Kazakhstan Instagram/TikTok sellers and bloggers sell through DMs. Hypotheses (H) — each must be confirmed or killed by Mom Test interviews:

* **H1 — DM overload.** Sellers answer the same "цена? / қанша тұрады? / как заказать?" questions dozens of times a day and lose orders in DMs.
* **H2 — Payment friction.** Buyers pay by Kaspi transfer to a phone number; seller manually matches screenshots to orders. Errors and lost money.
* **H3 — Link-in-bio tools don't fit KZ.** Taplink/Linktree are not tuned for Kaspi, ₸, Kazakh language, Telegram-first order flow; paid tiers feel expensive in ₸ for small sellers.
* **H4 — No attribution.** Sellers don't know which Reels/Story/bio link brought the sale.

**Kill / pivot criteria** (decided upfront):
* < 6 of 15 interviewees describe a concrete recent incident of H1 or H2 → pivot ICP (e.g. to experts selling consultations/courses).
* 0 commitments (pilot, intro, deposit) after 15 interviews → pivot.
* Interviewees already happy with Taplink + manual Kaspi and spend 0 ₸ & < 1h/week on it → kill the payment wedge, keep page + attribution only.

## 2. ICP

1. **Primary:** Instagram micro-sellers in KZ (clothes, cosmetics, handmade, food) with 1K–50K followers, 5–100 orders/month, selling via DM + Kaspi.
2. **Secondary:** Experts/bloggers selling consultations, guides, courses (digital products + booking).

## 3. Goals & metrics

| Metric | Target by defense |
| --- | --- |
| Real external users (creators with published page) | ≥ 20 |
| Activation ("Aha!"): page published **and** first order or lead received | ≥ 40% of signups |
| Public page p95 TTFB (cached) | < 150 ms |
| Funnel instrumented | UTM → landing → signup → publish → first order → D7 return |

## 4. V1 scope ("10-star core workflow")

> A seller signs up with Telegram, gets an AI-drafted page in 60 seconds, adds 3 products with ₸ prices, puts the link in Instagram bio — buyers order and pay, and the seller gets the order in Telegram.

### In scope (V1)
| # | Feature | Pain |
| --- | --- | --- |
| F1 | **Public page** `silteme.kz/@handle`: avatar, bio, links, product cards, WhatsApp/Telegram buttons; KZ/RU; cached at edge | H1, H3 |
| F2 | **Page builder**: profile, links (reorder), products (physical / digital / consultation), theme presets | H3 |
| F3 | **Checkout**: buyer name + phone (+ email optional) → (a) Stripe card checkout (test/live) or (b) Kaspi flow: show seller's Kaspi QR/link + "I paid" → seller confirms in Telegram | H2 |
| F4 | **Telegram seller bot**: new order/lead notifications, inline "Confirm payment" / "Mark shipped" buttons | H1, H2 |
| F5 | **Lead capture**: email/phone form with lead magnet (free PDF) delivered via Resend | H1 |
| F6 | **Click attribution**: per link/product click + UTM source counts; simple dashboard | H4 |
| F7 | **AI profile builder**: paste Instagram bio + 3 product descriptions → Gemini drafts bio, product copy in KZ+RU | onboarding friction |
| F8 | **Booking** (consultation product): seller weekly availability → slots in Asia/Almaty, no double booking | secondary ICP |

### Out of scope (V1) — cut list
Custom domains, multi-seller teams, inventory sync with Kaspi Magazin, courses/video hosting, own payment processing (we never hold funds), mobile apps, marketplace/discovery.

## 5. Pricing hypothesis (to test with fake-door)

> **CEO review F-1 (2026-12-17):** this is a hypothesis only. V1 stores `creators.plan` but does **not** enforce tier limits; limits ship only after the fake-door shows willingness to pay ([ceo-review.md](../product/ceo-review.md)).

| Tier | Price | Includes |
| --- | --- | --- |
| Free | 0 ₸ | page, 5 links, 3 products, Silteme badge |
| Pro | 2 490 ₸/mo | unlimited products, Telegram orders, attribution, no badge |
| Business | 6 990 ₸/mo | booking, lead magnets, AI builder unlimited, CSV export |

## 6. Growth loop
Every public page shows "Made with Silteme — create yours" (free tier) → visitor signup with `ref=@handle` → referrer gets 1 free Pro month.

### 6.1 404 page "Create your page" CTA (#94)
A visitor who lands on any 404, including a missing or unpublished `/@handle`, is a prospect: they were looking for a creator page, so offer them their own. The shared 404 view (`apps/web/components/NotFoundView.tsx`, used by both `app/not-found.tsx` and `app/p/[handle]/not-found.tsx`) gets a second button, **primary** style, labelled «Өз бетіңді жаса · Создать свою страницу», linking to `/login` (seller sign-up / sign-in). The existing «Silteme» button stays, in **outline** style, and keeps linking to `/`.
* The 404 is rendered on the server before any locale is known, so the label is bilingual (kk · ru) in one string, like the rest of the view.
* No API, data model or cache change; `openapi.yaml` is untouched. The CTA is a plain server-rendered link (no client JS, no `?next=`/redirect parameter, no handle in the URL), and the 404 status code is unchanged.
* Covered by a Playwright E2E test (AC-10.x). Metric: share of new sign-ups whose first visit was a 404 (tracked later via F6 attribution; out of scope here).

## 7. Non-functional
* Public page served from cache: p95 < 150 ms TTFB at 100K users tier; origin DB untouched on cache hit.
* Availability SLO 99.5% (prod), checkout endpoint error rate < 1%.
* All money in integer tiyn; all payments idempotent; PII never logged.
* Languages: Kazakh, Russian (EN optional).

## 8. Open questions
1. Is a direct Kaspi Pay merchant API reachable for small sellers, or only QR/link + manual confirm? (ADR-0003 assumes the latter.)
2. Do sellers prefer orders in Telegram or WhatsApp? (CusDev Q.)
3. Price sensitivity in ₸ — validate with fake-door landing.
