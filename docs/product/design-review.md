# gstack: /plan-design-review

**Skill:** gstack `plan-design-review` ([vendored](../../.agents/skills/vendor/gstack-plan-design-review/SKILL.md)).
**Target:**
- PRD F1 (public page) and F3 (checkout).
- The UI on `main`: `apps/web/components/storefront/*` and `apps/web/components/dashboard/*`.
- The rendered screenshots in [docs/design/](../design/): `storefront-mobile.png`, `checkout-sheet-mobile.png` and
  `landing-desktop.png`.

**Run:** 2026-12-17, unattended, by the Claude Code agent (issue #2). Degraded mode:
- The gstack designer binary is not installed, so no mockups were generated. The evidence is the existing screenshots
  and the code.
- `AskUserQuestion` was not available, so every fix below is a recommendation for the founder.

## Step 0
- **Initial rating:** 7/10. The UI is mobile-first and bilingual, ₸ is formatted, and empty states exist. The gaps are
  about trust, hierarchy and the build used for the screenshots.
- **DESIGN.md:** absent. Tokens live in Tailwind/shadcn config only. Flagged in Pass 5.
- **Focus:** the buyer path from IG bio → storefront → checkout sheet. That is the money path and the 7-minute demo.

## Pass 1: Information architecture: 7/10
```
  STOREFRONT (390px)                      CHECKOUT SHEET
  [KK|RU]                                 Title + "Төлем тікелей сатушыға түседі"
  Avatar · Name · Bio                     Name · Phone(+7) · Address · Qty · Note
  [IG] [WA] icon buttons                  Payment: [Kaspi] [Карта]
  Link buttons (Instagram, Каталог PDF)   Total ............ 2 490 ₸
  Product cards (type badge, title,       [ Тапсырыс беру ] (primary)
  price, "Сатып алу")
```
- **Gap:** "Instagram" appears twice above the fold, once as an icon button and once as the first link button (seed
  data `seed.ts:36`). Products, the thing that sells, start below the first screen.
- **Fix to 10:** in the seed and the onboarding default, don't create an Instagram *link* when the IG social icon
  exists. Keep only one link row above the fold.

## Pass 2: Interaction state coverage: 8/10
| Feature | Loading | Empty | Error | Success | Partial |
| --- | --- | --- | --- | --- | --- |
| Storefront products | ISR, no spinner | `EmptyState` (storeEmptyTitle) ✅ | Not-found view ✅ | ✅ | — |
| Checkout submit | `Button loading` ✅ | — | toast + Problem detail ✅; slot taken → `slotTaken` ✅ | order page `/o/[id]` ✅ | Kaspi "I paid" pending ✅ |
| Dashboard products | ✅ | `EmptyState` ✅ | toast ✅ | ✅ | — |
- **Gap:** an offline or slow network during submit shows only the generic toast. Nothing says "your order may already
  be created". The Idempotency-Key makes a retry safe, so the UI should say "Retry" (same key).

## Pass 3: User journey and emotional arc: 7/10
| Step | User does | Feels | Supported? |
| --- | --- | --- | --- |
| 1 | Taps the bio link from Reels | Curious, impatient | ✅ cached page, < 1 s |
| 2 | Sees the products | "Is this the real seller?" | ⚠️ no trust signal except the "Kaspi ✅" emoji in the bio |
| 3 | Opens checkout | "Will I lose my money?" | ✅ "Payment goes directly to the seller" line |
| 4 | Pays by Kaspi, taps "I paid" | Anxious until confirmed | ✅ order status page, plus the seller confirm in Telegram |
- **Fix to 10:** show a verified badge on the storefront (Telegram-verified seller, joined date) at step 2. It is
  data we already have from Telegram login.

## Pass 4: AI slop risk: 8/10
- Warm sand palette, real KZ copy ("Сатып алу", "Тапсырыс беру") and no stock gradients. Litmus "could this be any
  SaaS?" → **NO**.
- **Hard-rule hit:** the screenshots in `docs/design/` were captured from `next dev`. The Next.js dev indicator ("N"
  bubble) **covers the price of the second product** ("1 900 ₸") and the checkout CTA. That is a defect in the
  evidence, not in the product. **Retake the screenshots from `next build && next start`**, because they go into the
  defense deck.

## Pass 5: Design system alignment: 5/10
- There is no `DESIGN.md`. Tokens (sand background, green `primary`, radius) exist only in code.
- **Conflict:** on the checkout sheet the selected payment method is **black** (`Kaspi`) and the primary CTA is
  **green**. Two "primary" colours compete in one viewport.
- **Fix:** selected segmented controls use `primary` at 10 % tint with a `primary` border. Black is kept for text only.
  Write the tokens down in `DESIGN.md`.

## Pass 6: Responsive and accessibility: 7/10
- 390px layout ✅. Touch targets on the CTA and the quantity stepper are ≥ 44px ✅. 27 components use `aria-*` or `role`.
- **Gaps:**
  - No `prefers-reduced-motion` handling for the bottom-sheet animation.
  - The language switch is a two-button pill with no `aria-pressed` check in tests.
  - Grey placeholder text on sand needs a contrast check (WCAG AA 4.5:1).

## Pass 7: Unresolved design decisions
| Decision needed | If deferred |
| --- | --- |
| Trust signal on the storefront (verified badge?) | Buyers bounce at step 2, and that is invisible in metrics |
| Payment selector colour (fix the black vs green conflict) | Users read "Kaspi" as the submit button |
| Retry copy after a network error | Duplicate orders are prevented by idempotency, but users still worry |
| Product images: placeholder icon vs required photo | Cards look empty for sellers without photos |

## Completion summary
- **Score:** IA 7, States 8, Journey 7, Slop 8, System 5, A11y 7. **Overall 7/10.**
- **Status:** `issues_open`. 4 decisions need the founder. The screenshot retake is a must-do before the deck is final.

## What we cut or changed because of this review
| Pushback | Decision | Spec diff / issue |
| --- | --- | --- |
| Duplicate Instagram row above the fold | Recommended: no IG link row when the IG icon exists | needs founder (seed + onboarding default) |
| Dev overlay hides prices in the design screenshots | **Done:** `devIndicators: false` in `next.config.mjs`; screenshots retaken with the anthropic `webapp-testing` skill (`SCREENS=1 playwright test screens`) | this PR |
| Two competing primary colours in checkout | **Done** (anthropic `frontend-design` skill): selected method uses the page accent at 10 % tint + accent ring, so black is no longer a second "primary" | `Checkout.tsx` MethodPicker, this PR; E2E 6/6 green |
| No DESIGN.md | Recommended: write the tokens down | follow-up |
