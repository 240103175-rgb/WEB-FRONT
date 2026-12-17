# Anti-wrapper / kill-the-prompt test (validation method 1)

**Question (requirement §1.4.1):** can a seller get Silteme's core value by pasting a prompt into ChatGPT or Claude in
30 seconds?

**Method:** we split the V1 workflow (PRD §4, "10-star core workflow") into steps. For each step we name what a chat
assistant produces from one prompt, and what Silteme does that a prompt cannot. Every Silteme claim points to code that
is on `main` and to the test that proves it.

| # | Step of the seller's job | What a 30-second prompt gives | What it cannot give, and Silteme does | Proof in repo |
| --- | --- | --- | --- | --- |
| 1 | Write bio and product copy in KK + RU | ✅ **Fully replicable.** This is a wrapper feature, and we say so | Only guardrails: no invented prices, ≤ 2 emoji, Kazakh really Kazakh | `apps/api/evals/ai-draft` (30-case golden eval, CI) |
| 2 | Have a public link for the IG bio | ❌ Text only, no URL | Persistent `silteme.kz/@handle`, cached at the edge and Redis, p95 target < 150 ms, survives Reels spikes | `apps/web/app/p/[handle]/page.tsx`, `test/integration/public-page.test.ts` (cache hit = 0 DB reads) |
| 3 | Take an order with buyer name, phone and quantity | ❌ No form, no storage | Order rows with integer-tiyn money, buyer PII encrypted, idempotent retries (`Idempotency-Key`) | `services/orders.ts`, `test/integration/checkout.test.ts` |
| 4 | Get paid by Kaspi and know which transfer is which order | ❌ Cannot see a bank transfer or hold state | Order state machine `pending → awaiting_confirmation → paid`, only through a seller confirm or a verified Stripe webhook, never a client redirect | `domain/orderState.ts`, `orderState.test.ts`, AGENTS.md invariant 1 |
| 5 | Be notified instantly where the seller works | ❌ The chat is pull-only | Telegram bot pushes each order with inline Confirm / Shipped buttons, queued with retry so the order survives a Telegram outage | `integrations/telegram.ts`, worker jobs |
| 6 | Sell a consultation slot only once | ❌ No shared state across buyers | Unique `(product_id, slot_start)` for non-cancelled bookings, so a double-sell returns 409 | `domain/slots.ts`, `checkout.test.ts` |
| 7 | Deliver a paid PDF only to payers | ❌ | Signed, short-lived download URL, issued only for `paid` orders | `signedDownloadUrl`, invariant 5 |
| 8 | Know which Reel brought the sale | ❌ No tracking across visitors | Click and UTM attribution per link and product, flushed in batches | `routes/public.ts` events, `jobs/handlers.ts` flush_clicks |

## Verdict
- **Step 1 (AI copy) is a wrapper.** We keep it only as onboarding sugar, and its quality is gated by the eval.
- **Steps 2–8 are the product:**
  - persistent multi-user state;
  - real-time triggers;
  - an external system action (Telegram);
  - money correctness (idempotency, state machine);
  - concurrency guarantees.
- These are exactly the categories §1.4.1 lists as non-replicable. A seller who pastes a prompt still has to run their
  store in DMs.

## What this does *not* prove
- It does not prove sellers **want** steps 2–8 enough to switch from Taplink and manual Kaspi. Only the Mom Test
  interviews (#3), the fake-door (#5) and the concierge pilot (#6) can show that.
- This document is the "can't be replicated" half of the argument. The "will pay" half is still open.
