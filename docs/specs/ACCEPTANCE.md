# Acceptance criteria — V1 (Given / When / Then)

Each criterion maps to an automated test. IDs are referenced from issues and PRs.

## F1 Public page
* **AC-1.1** Given a published page `@aru_shop`, when a visitor opens `/@aru_shop`, then links and active products render in the page's default locale with ₸ prices formatted `2 490 ₸`. *(E2E)*
* **AC-1.2** Given a cached page, when it is requested, then no Postgres query is executed (asserted via OTel span count / query counter). *(integration)*
* **AC-1.3** Given a creator edits a link, when the page is requested again, then the change is visible within 5 s. *(E2E)*
* **AC-1.4** Unpublished or unknown handle → 404 page, no stack trace. *(E2E)*

## F3 Checkout
* **AC-3.1** Same `Idempotency-Key` sent twice → one order, identical response. *(integration)*
* **AC-3.2** Stripe webhook with bad signature → 400, order unchanged. *(contract + integration)*
* **AC-3.3** Same Stripe event delivered twice → one `paid` transition. *(integration)*
* **AC-3.4** Kaspi order never becomes `paid` from a buyer request; only seller `confirm_payment`. *(integration, red-team)*
* **AC-3.5** Two concurrent checkouts for the same consultation slot → exactly one 201, the other 409. *(integration, concurrency)*
* **AC-3.6** Stripe API down (mock 503) → checkout offers Kaspi only; no 5xx to the buyer. *(integration)*

## F4 Telegram bot
* **AC-4.1** New order → seller receives a Telegram message within 10 s with masked buyer phone and buttons. *(integration with mock)*
* **AC-4.2** Pressing "Confirm payment" twice → one transition, second press answers "already confirmed". *(integration)*

## F5 Lead capture
* **AC-5.1** Valid email + consent → lead stored, Resend email queued; duplicate email → 201 with same id. *(integration)*
* **AC-5.2** Missing consent → 422. *(contract)*

## F6 Attribution
* **AC-6.1** Visit with `?utm_source=reels_12` then order → order.utm_source = `reels_12`, shown in analytics by source. *(E2E)*

## F7 AI builder
* **AC-7.1** Given seller text, draft returns bio in kk and ru, ≤ 300 chars each; golden-set eval ≥ 90% pass on format + no invented prices. *(eval)*

## F8 Booking
* **AC-8.1** Slots shown in Asia/Almaty, stored UTC; a booked slot disappears for other visitors within 30 s. *(E2E)*

## F9 Seller tools (#44)
* **AC-9.1** Seller saves a Kaspi Gold number (`+7XXXXXXXXXX`, else 422); a Kaspi checkout returns it so the buyer can copy it. *(integration)*
* **AC-9.2** `/me/orders*` returns the buyer's full phone in `buyer_phone` to the owning seller only (one-tap WhatsApp); public order status and other sellers never see it; it is never logged. *(integration)*
* **AC-9.3** `PUT /me/products/order` reorders the caller's products, ignores foreign ids, and invalidates the public page cache. *(integration)*
* **AC-9.4** `POST /me/uploads` signs only jpeg/png/webp ≤ 5 MB or pdf ≤ 20 MB; the storage policy enforces type and size; private PDFs are unreachable without a signed URL; a product can reference only its own seller's file (else 403). *(integration + unit SigV4 vector)*

## F10 404 page CTA (#94)
* **AC-10.1** Given no creator with the valid but unused handle `nosuch_<random>` exists (it matches `^[a-z0-9_.]{3,30}$`, so the API answers "not found" rather than 422), When a visitor opens `/@nosuch_<random>`, Then the response status is 404 and the 404 view («Бет табылмады») is shown. The same view, with the CTA, is shown with status 404 for a route that is not a handle, e.g. `/definitely-not-a-route`. *(e2e)*
* **AC-10.2** Given the 404 view is shown, Then a link with the accessible name «Өз бетіңді жаса · Создать свою страницу» is visible and its `href` is `/login`. *(e2e)*
* **AC-10.3** Given the 404 view is shown, When the visitor clicks «Өз бетіңді жаса · Создать свою страницу», Then the browser navigates to `/login` and the login page renders. *(e2e)*
* **AC-10.4** Given the 404 view is shown, Then the CTA uses the button `primary` (default) variant, and the «Silteme» link is still visible, still uses the `outline` variant and still has `href="/"`; the CTA comes before «Silteme» in DOM/tab order. *(e2e, via `data-variant`)*
* **AC-10.5** The CTA label contains both a Kazakh and a Russian part; no new string is English-only. The 404 view makes no client-side API request: the browser sends nothing to the API origin. (The server-side `/@handle` lookup that decides the 404 is unchanged; `openapi.yaml` is untouched.) *(review + e2e network check)*
