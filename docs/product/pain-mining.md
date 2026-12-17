# Pain mining: public reviews of the market leader (validation method #4)

**Status:** done on 2026-12-17 (#59). **What this is:** desk research on public data. It is **not** customer
development and does not replace the 15 Mom Test interviews (#3).

## Method
| | |
| --- | --- |
| Source | Google Play, *Linktree: Link in bio creator* (`ee.linktr.admin`), public "All reviews" dialog, sort "Most relevant", locale en-US |
| Collected | 2026-12-17, in a browser, by scrolling the dialog. No login, no scraping API |
| Sample | **107 reviews with text** (rows that had only "found this helpful" text were dropped). Dates range from 2022 to Dec 2026 |
| Store-wide context | 1M+ installs, 65K reviews, 4.6★ on the listing (the "most relevant" sample is skewed toward complaints, which is what pain mining wants) |
| Classification | Keyword rules, run in the page (rules below). One review can hit several themes. The counts are approximate: keyword rules miss sarcasm and can over-match |
| Raw text | **Not committed.** These are third-party reviews. Only aggregates and paraphrases are kept here |

Taplink is the leader in KZ/CIS. It has no official Android app with a meaningful review base (the Play search returns
only third-party clones), so its pains must come from the interviews and from Telegram/VK chats (to do, see below).

## Star distribution (n = 107)
| ★1 | ★2 | ★3 | ★4 | ★5 |
| --- | --- | --- | --- | --- |
| 43 | 19 | 15 | 6 | 24 |

## Themes
| Theme | Mentions (all) | In 1–2★ reviews | Typical complaint (paraphrased) | What Silteme does about it |
| --- | --- | --- | --- | --- |
| Reliability: crashes, slow, login loops, captcha puzzles | 33 | 28 | "after the update I can't log in", "every tap takes seconds" | Telegram Login (no passwords or captcha), cached public page (ISR + Redis), p95 SLOs in load tests |
| Billing & cancellation: surprise charges, refunds, price hikes | 22 | 16 | Charged for a year instead of a month; a plan silently moved to a pricier tier; cannot cancel | One monthly price in ₸. Kaspi transfer, no card-on-file auto-renew for the Pro reservation |
| Paywall on basic features | 21 | 12 | Social links or analytics locked behind Pro; trial forced at signup | Free tier includes links, products and Kaspi checkout; Pro is for volume |
| Mobile app much weaker than web | 17 | 12 | Have to switch to desktop to change basic things | Mobile-first dashboard: the whole editor works at 390 px |
| Support unresponsive | 19 | 12 | Bot replies, tickets dropped | Support in a Telegram chat, in kk/ru |
| Payments / orders / shop wanted or broken | 11 | 4 | "wish I could take orders and payments"; payouts require a US SSN; currency stuck on USD | **Core product:** Kaspi/Stripe checkout in ₸, orders in a CRM, Telegram notifications |
| AI features unwanted | 4 | 3 | Users dislike AI scraping their content | The AI page builder is opt-in and only drafts; nothing is published without the seller |
| Link banned or flagged as spam | 3 | 1 | Platform treats the link as spam | Own domain per seller (roadmap) |

### Keyword rules (reproducible)
```
reliability   /crash|slow|lag|bug|glitch|freez|won't open|wont open|can't log|cant log|log in|login|sign up|frozen|not loading|stuck|error|went wrong|puzzle|verify/
billing       /refund|charg|cancel|subscription|price|\$|paid|pay for|greedy|expensive/
paywall       /free version|not free|upgrade|pro plan|paying|trial|more free features|full membership/
mobile<web    /website|web version|browser|desktop|online in order|go on the computer/
support       /support|customer service|help team|cs |respond|no one|nobody/
payments      /payment|orders|shop|sell|seller|cashapp|venmo|ssn|earnings|currency/
ai            /\bai\b|genai|generative/
bans          /banned|spam|suspended/
```

## What it tells us (and what it does not)
1. **The #1 pain in the category is not features: it is trust.** Reliability, billing and support make up most of the 1–2★ reviews. A KZ product wins on "it just works on a phone, and you pay in ₸, in a clear way".
2. **Payments are a real but minor ask among Linktree users** (11/107). Our core hypothesis is that KZ sellers need Kaspi checkout (H2). It is **not confirmed by this data**: Linktree users are mostly creators, not Instagram shops. This must be validated in interviews (#3), and the fake-door (#5) measures it directly.
3. **Mobile-first matters.** 17 mentions say the app is worse than the web. That supports the mobile-first dashboard (#42).

## Next pain-mining sources (team, ~2 h)
- Taplink reviews on otzovik.com / irecommend.ru, and Taplink's own Telegram support chat (public messages only).
- KZ Telegram chats for Instagram sellers: count "как принять оплату / Kaspi" questions over 30 days.
- Record only counts and paraphrases here. Never store names, handles or phone numbers.
