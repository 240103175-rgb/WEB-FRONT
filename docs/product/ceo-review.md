# gstack: /plan-ceo-review

**Skill:** gstack `plan-ceo-review` ([vendored](../../.agents/skills/vendor/gstack-plan-ceo-review/SKILL.md)).
**Target:** [PRD v0.1](../specs/PRD.md) plus the V1 that is on `main` (commit `4c45cbd`).
**Run:** 2026-12-17, unattended, by the Claude Code agent (issue #2). The gstack binaries are not installed, so the skill
ran in its documented degraded mode:
- Reality rows were worked by hand, with receipts.
- There is no telemetry, brain cache or outside voice.
- `AskUserQuestion` was not available. Every choice below is a **recommendation awaiting the founder's confirmation**,
  not an approved decision.

## Pre-review system audit
- **History:** 30 recent commits. The app stack (#8–#21, #42, #44) and infra (#27–#32) are merged. The product docs
  (CusDev log, validation, unit economics) are still templates.
- **TODO/FIXME:** 9 files, all UI copy or test markers. None mark an unfinished money path.
- **Design doc:** none (`/office-hours` has not run with the founder yet). The PRD is the source of truth.

## Step 0
### 0A. Premise challenge
- **Real problem:** KZ Instagram micro-sellers lose orders and money in DMs, and in manual matching of Kaspi
  screenshots (H1, H2).
- **Problem the PRD solves directly:** H2 is solved directly. The Kaspi "I paid" flow plus the seller's Telegram
  confirm removes the screenshot hunt.
- **Problem it solves only by proxy:** H1. A link page reduces repeated "цена?" questions only if buyers open the link
  instead of writing to DM. That is a behaviour change on the buyer side that nothing in V1 measures.
- **Cost of doing nothing:** the seller keeps Taplink and DMs. Every one of the PRD's pains is survivable today. That is
  why the kill criteria in §1 matter more than any feature.
- **Biggest premise risk:** H1, H2 and H3 are all **unvalidated**. `cusdev-log.md` has 0 of 15 interviews. The V1 was
  built before the validation it was meant to follow (requirements §1.2 and §1.3).

### 0B. Existing code leverage (reality rows)
```
REALITY: premise-table   finding  4 hypotheses, 0 verified (unverified=4): cusdev-log.md rows S01–S15 empty  docs/product/cusdev-log.md:9
REALITY: already-done    pass     F1–F8 are all implemented and merged; nothing in the PRD is still unbuilt  apps/api/src/routes/public.ts, apps/web/app/p/[handle]/page.tsx:1
REALITY: surface-check   finding  Pricing tiers (§5) are not enforced: creators.plan exists, but no code reads it  apps/api/src/db/schema.ts:39
REALITY: binding-decisions pass   ADR-0003 (Kaspi manual confirm, never hold funds) is respected by the order state machine  apps/api/src/domain/orderState.ts
REALITY: numbers         finding  "≥ 20 real users" and "≥ 40 % activation" have no source data; no D7 metric exists in code  docs/specs/PRD.md:33
REALITY: deferred-asks   finding  The growth loop reward ("1 free Pro month") is recorded but never granted: referrals row only  apps/api/src/routes/auth.ts:77
REALITY: pr-count        pass     One issue per feature, so the review maps to existing issues; no new PR is implied
```
PLAN_REALITY (manual): 7 rows, 3 pass, 4 findings.

### 0C. Dream state
```
  CURRENT STATE                     THIS PLAN (V1)                         12-MONTH IDEAL
  DM + Taplink + manual Kaspi  ---> cached KK/RU page, Kaspi "I paid"  ---> the default checkout link for KZ IG sellers:
  screenshots, no attribution       + Telegram confirm, AI draft,          Kaspi Pay API (if it opens), repeat-buyer
                                    click attribution                      CRM, paid Pro at >5 % conversion
```
V1 moves toward the ideal on the payment and seller-workflow axis. It does not move on proof that sellers will pay.

### 0D. Alternatives
| Option | What | Verdict |
| --- | --- | --- |
| A | Keep V1 as is and polish the features | Rejected. More features don't fix the 0 interviews |
| **B (recommended)** | Freeze features. Spend the remaining effort on the validation the PRD already promises (CusDev, fake-door, concierge) and on the one metric that matters: a published page with a first order | **Recommended** |
| C | Pivot to the secondary ICP (experts selling consults) now | Premature. Only CusDev can trigger the kill criteria |

### 0E. Mode
**Recommended mode: HOLD SCOPE.** The PRD already lists 8 features and all of them are built. EXPANSION would add scope
to an unvalidated product. REDUCTION would remove working, tested code for no gain. HOLD SCOPE instead turns the review
toward the failure paths and the proof gaps of what already exists.
*Mode not confirmed by the founder (unattended run).*

### 0I. Temporal interrogation (the first hour of a real seller)
| Minute | What happens | Hidden decision found |
| --- | --- | --- |
| 0–1 | Opens landing and signs in with Telegram | OK. The Telegram login widget needs a real bot domain, so it is blocked until the `.kz` domain exists (#26) |
| 1–3 | Pastes bio, gets the AI draft | Prices come only from the seller's own text (golden eval, #20) |
| 3–10 | Adds 3 products and their Kaspi Gold number | The Free tier allows 3 products, but nothing enforces it (**F-1**) |
| 10–15 | Puts the link in the IG bio | Is the badge's referral reward ever paid? No (**F-2**) |
| day 1–7 | First order arrives in Telegram, the seller confirms Kaspi | "Activation" and "D7 return" cannot be measured (**F-3**) |

## Review sections (HOLD SCOPE)
1. **Architecture:** no issues. Edge/Redis cache on the read path, idempotent orders, BullMQ for external calls
   (ARCHITECTURE.md, ADR-0002).
2. **Error and rescue:** the pending → expired job exists (`jobs/handlers.ts:125`). Telegram and Resend failures retry
   from the queue, and the order is still created (AGENTS.md external-call rule).
3. **Security:** webhook signatures are verified before parsing, and PII is kept out of logs (semgrep rule
   `no-pii-in-logs`). No new findings.
4. **Data flow edge cases:** double "I paid" taps and a double confirm are idempotent (invariant 2). A booking
   double-sell is blocked by a unique index. No issues found.
5. **Code quality:** the complexity ceiling is 15 and knip runs in CI. No issues found.
6. **Tests:** 77 API, 10 web, 6 E2E and 30 AI-eval cases. The gap is on the business side: no test proves the plan limits,
   because no limits exist (F-1).
7. **Performance:** p95 < 150 ms is claimed from design, not measured. The load suite exists, but there is no cluster
   (#33).
8. **Observability:** the funnel in §3 (UTM → signup → publish → first order → D7) is only partly instrumented. Clicks
   and UTM are stored, but there are no publish or D7 events (F-3).
9. **Deployment:** Helm with `--atomic`, smoke test and rollback is ready. It is blocked on AWS and the domain.
10. **Long-term trajectory:** the plan says "we never hold funds", which keeps Silteme out of payment-licensing scope.
    Keep it.
11. **Design and UX:** see [design-review.md](design-review.md).

## Findings and recommendations
| # | Finding | Severity | Recommendation (awaiting founder) |
| --- | --- | --- | --- |
| F-0 | V1 was built before any interview. Requirement §1.2 says validation comes *before* code | **Critical for grading (Product 30 %)** | Run the 15 Mom Test interviews (#3) and the fake-door (#5) now. Log honestly that code came first, and record what CusDev changes |
| F-1 | Pricing tiers are not enforced (`creators.plan` is never read) | High | Keep the free tier unlimited until the fake-door shows willingness to pay. Change PRD §5 to say "pricing is a hypothesis; limits not enforced in V1" |
| F-2 | The referral reward is promised on the badge but never granted | Medium | Either grant `pro_until = now() + 30d` on the referred creator's first publish, or remove the promise from the copy. A promise that is never paid out breaks trust |
| F-3 | The activation and D7 metrics in PRD §3 have no events | Medium | Add `page_published` and `first_order` timestamps on `pages`, and compute D7 from `sessions`. Without them the "< 24 h iteration" loop has no signal |
| F-4 | "≥ 20 real users by defense" has no plan | High | Concierge pilot (#6) with 5 sellers. Count only creators who published *and* got a lead or order |

## NOT in scope (recommended)
- **Rejected:** Kaspi Pay merchant API (PRD §8 Q1 is still open, and ADR-0003 stands). Custom domains. Mobile apps.
- **Deferred (TODOS):** CSV export (Business tier) until a paying Business user asks for it.

## What already exists
All of F1–F8, the golden AI eval, CI gates, Helm/Terraform and the OTel stack. The review proposes **no new features**.

## Completion summary
- **Mode:** HOLD SCOPE (recommended, unconfirmed).
- **Findings:** 5. Critical: 1 (F-0, a process gap, not a code gap).
- **Status:** `issues_open`. Founder decisions on F-1 to F-4 are pending, and so are interviews.

## What we cut or changed because of this review
| Pushback | Decision | Spec diff / issue |
| --- | --- | --- |
| Validation came after code | Freeze features, do CusDev and the fake-door first | #3, #5, #6 (people) |
| Pricing tiers are not enforced | PRD §5 is marked as a hypothesis, with limits not enforced in V1 | [PRD.md](../specs/PRD.md) §5 (this PR) |
| The referral reward is never paid | The founder decides: implement it or remove the promise | open, needs founder |
| No activation / D7 signal | The founder decides: add `page_published` and `first_order` events | open, needs founder |
