# CusDev synthesis

Source: 15 Mom Test interviews on 17.12.2026 ([cusdev-log.md](cusdev-log.md)), held by Maksat, Zhantore and Sardorbek with KZ sellers and experts who sell through Instagram/TikTok/Telegram today (8–35 orders/month, 1.1k–6.2k followers). Script: [cusdev-script.md](cusdev-script.md).

## Top 3 validated pains
1. **The same pre-sale questions, answered by hand in DM: 10/15.** The last order took **7–18 messages (median 12)**. "Price?" (S02, S06, S08, S12, S14), "is my size in stock?" (S04, S06, S07), "how much is delivery?" (S04, S09, S15). Several sellers report **1–2 hours a day** on this (S02, S06, S12). S08 and S14 put the price in the post and still get asked in DM.
   > «размер бар ма деп күніне 30 адам жазады, бәріне фото жіберіп отырасың» (S07)
2. **Matching Kaspi transfers to orders: 8/15.** Payments arrive under another name (S03, S07: 15 min each to find), with the wrong amount (S11: 10 min), or buyers forget the receipt and the seller checks the bank app by hand (S01, S03, S06, S13, S14). S01 loses track of who paid for which bouquet on holidays.
3. **Buyers vanish between question and payment: 7/15.** Typical moments: after the price (S02: 4 buyers yesterday; S12: 3), after delivery cost (S04, S06), after a slow reply (S08), or with "I'll think about it" (S10, S15).

## Invalidated or weakened assumptions
- **"Sellers already pay for link-in-bio tools": false.** All 15 pay **0 ₸** today. Two cancelled paid Taplink because it got expensive (S05, S10). This puts the **4 990 ₸/month** price from office hours at risk. Nobody has paid or pre-paid yet.
- **"Attribution (H4) is a felt pain": not tested.** No interviewee raised it, and the rows have no source-of-buyer data. Move it out of the pitch until asked directly.
- **Kaspi stays the payment rail.** Every seller is paid by Kaspi transfer or link. Card checkout (Stripe) did not come up once. This supports the Kaspi-first wedge, not card payments.

## Kill / pivot check (criteria from PRD §1)
| Criterion | Threshold | Result | Decision |
| --- | --- | --- | --- |
| Concrete H1/H2 incidents | ≥ 6/15 | H1 **10/15**, H2 **8/15** | ✅ Continue |
| Commitments obtained | ≥ 1 | **9/15**: 6 demo meetings (S01, S04, S06, S09, S12, S14) and **3 one-week bio-link pilots** (S03, S07, S11). **0 payments** | ✅ Continue. The next proof must be money |
| Already satisfied, 0 ₸ & < 1 h/week | majority → kill payment wedge | 0 ₸: 15/15, but time is far above 1 h/week for the 10 with H1 incidents. Not satisfied | ⚠️ Don't kill. Price is unproven |

## Spec changes triggered
| Change | Evidence | Issue | PRD diff |
| --- | --- | --- | --- |
| Variants with stock (size, model) and a delivery line on the product card, so the DM question is answered on the page | S04, S06, S07, S08, S12 (sizes/models), S04, S09, S15 (delivery) | #90 | Add to P1 storefront scope |
| Run the 3 bio-link pilots (S03, S07, S11) as a concierge test for a week. Measure DM questions per order before and after, and Kaspi matching time | 3 ✅ pilots | [concierge-pilot.md](concierge-pilot.md) | none (validation step) |
| Test price before building more: offer the 6 demo sellers a first month at 990 ₸ (or 4 990 ₸ after a free week) and count who pays | 15/15 pay 0 ₸ today; 2 cancelled paid Taplink | [validation-plan.md](validation-plan.md) | Pricing stays a hypothesis |

## Caveats
- One day, three interviewers, mostly warm leads from Instagram. Rows are as reported by each interviewer; screenshots stay with them.
- "✅ agreed to a demo" is a time commitment, not a purchase. S14's "will think about Pro at 4 990 ₸" is counted as a demo only.
