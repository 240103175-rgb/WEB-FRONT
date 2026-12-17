# gstack: /office-hours

**Skill:** [`.agents/skills/vendor/gstack-office-hours`](../../.agents/skills/vendor/gstack-office-hours/SKILL.md), Startup mode (Phase 2A: Reality check plus the six forcing questions).
**Date:** 2026-12-17. **Founder:** team Product owner. The session ran in Kazakh; the answers below are translated as closely as possible.
**Privacy:** customer names stay out of the repo, so the first user is "A.N." here.

> The answers are the founder's own words. Where a claim has no artifact attached yet, the "Evidence status" column says so.
> Nothing in this file is a measured number unless a source is linked.

## Session log

| # | Question (gstack) | Founder's answer | Partner's position (pushback) | Evidence status |
| --- | --- | --- | --- | --- |
| 0 | **Reality check:** one real outcome yet? Name them. | Yes. A.N., a work partner who runs a shop selling ethnic clothing, took orders from his own customers through the site. | Strongest answer in the session: a named person in a named niche. But prod is not live yet (#26), so the team must record *how* he used it and keep proof. | ⚠️ Founder's statement. Proof to attach: order rows or screenshots, with buyer data removed. |
| 1 | **Demand reality:** who would be upset if it disappeared tomorrow? | Kazakhstan has many sole proprietors (ИП) who sell online and could use it. | **Not demand.** "Many ИП" is market size. Demand is A.N. asking when his page will be back. | ❌ No evidence yet. |
| 2 | **Status quo:** what do they do today, and what does it cost? | They send a Kaspi payment link or a remote-payment request by hand. | Right direction; that manual loop is what Silteme replaces. Now put a number on it. | Follow-up answer: **about 10 minutes per order** (founder's estimate for A.N.). Orders per month not given. |
| 3 | **Desperate specificity:** name the human who needs this most. | Any business. | **Red flag.** A product for everyone is wanted by no one in particular. Recommended ICP: an ИП selling clothing via Instagram, 30–200 orders a month, i.e. A.N.'s profile. | Founder **declined** to narrow (follow-up: "no"). Recorded as an open disagreement; see the decision table. |
| 4 | **Narrowest wedge:** smallest version someone pays for this week? | First answer: 20–30k ₸. Follow-up: a **monthly subscription at 4 990 ₸**. | A concrete price beats "freemium later". But the price was not yet put to A.N., so it is a hypothesis. | ❌ Not asked of any customer yet. |
| 5 | **Observation & surprise:** watched someone use it unaided? | Not yet. | **Assignment #1** (below). Watching, not demoing, is where the 3 iteration cycles for `CHANGELOG.md` should come from. | ❌ Not done. |
| 6 | **Future-fit:** more or less essential in 3 years? | The link is safe, and every user can build a landing page that fits the Kazakhstan niche. | "Safe" is table stakes; every competitor claims it. The KZ fit is the real edge. | Follow-up: Kaspi already offers shop pages, but not every ИП can get onto Kaspi, and competition there is different, so many ИП do not use it. **That is the thesis:** sellers who are *off* the Kaspi marketplace but still take Kaspi payments. |

## Diagnosis

* **Stage:** pre-launch, with one design-partner user (A.N.) claimed. No payment yet.
* **Strongest signal:** a real seller in ethnic clothing used the flow with his own buyers. It is worth more than any market-size argument, if it is documented.
* **Weakest point:** the ICP. "Any business" makes the landing page, the cold-DM list (#6) and the fake-door (#5) unfocused.
* **Sharpest wedge:** sellers who are not on the Kaspi marketplace but whose buyers pay with Kaspi. The ~10 minutes of manual work per order is the pain to sell against.

## Assignment (one action)

Sit next to A.N. while he creates or updates his page **on his own phone, without help**. Write down every place he hesitates. Then ask him to pay the first month at 4 990 ₸, or to sign a priced LOI. File each friction point as a `cusdev-feedback` issue; those are the iteration cycles that go into `CHANGELOG.md`.

## What we cut or changed because of this review
| Pushback | Decision | Spec diff / issue |
| --- | --- | --- |
| Q4: no concrete paid offer | Price to test is **4 990 ₸ / month** (one plan). It replaces the two-tier Pro 2 490 / Business 6 990 assumption in the fake-door test. Limits stay unenforced in V1 until someone pays. | #5 (fake-door pricing); unit-economics ARPU to be recomputed once the fake-door has data (#35) |
| Q6: Kaspi already has shop pages | Positioning: "for ИП who sell outside the Kaspi marketplace but take Kaspi payments". The landing page and DM script lead with the 10 minutes saved per order, not with "safety". | #5, #6 |
| Q3: "any business" | **Not changed (founder's call).** The partner recommends targeting clothing sellers on Instagram first. The cold-DM list (#6) should still start from A.N.'s niche so the first results are comparable. | #6 |
| Q0/Q5: one user, never observed | No new features until A.N. has been observed once. Any friction found becomes a `cusdev-feedback` issue. | #3 |
| Q0: proof of use | Attach anonymized proof of A.N.'s orders (no buyer names or phones) to `cusdev-log.md`. | #3 |
