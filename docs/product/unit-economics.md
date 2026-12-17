# Unit economics

**Status:** a model built from list prices and the Terraform sizing (2026-12-17). No real traffic or paying users exist
yet, so every **assumption** is marked and is to be replaced by fake-door, CusDev and load-test (#33) numbers.
**FX:** 1 USD = 467.52 ₸, the National Bank of Kazakhstan official rate for 2026-12-16 (source at the bottom).

## Per-user drivers (an "active user" = a creator with a published page in the month)
| Driver | Per active creator / month | Unit price (source) | $ / creator |
| --- | --- | --- | --- |
| LLM: AI page draft (F7) | 1 draft ≈ 1.5k input + 1k output tokens (**assumption**, from the prompt size and a 300-char bio ×2 locales + 3 products) | Gemini Flash-Lite paid tier: $0.25 / 1M in, $1.50 / 1M out | **$0.002** |
| Email: lead magnets + receipts (Resend) | 20 emails (**assumption**) | Free 3k/mo; Pro $20 for 50k, then $0.90 / 1k | see the scale table |
| Telegram seller bot | any | free (Bot API) | $0 |
| Payments | — | Kaspi goes straight to the seller; Stripe fees are paid by the seller's own Stripe account (ADR-0003: we never hold funds) | $0 |
| Cloud infra (EKS, RDS + Proxy, Redis, NAT) | shared | Terraform estimate ([infra/terraform/README.md](../../infra/terraform/README.md)), [finops.md](../infra/finops.md) | see the scale table |

## Cost per active user at 1K / 10K / 100K
| Users | Infra $/mo | LLM $/mo | Email $/mo | Total $/mo | **Cost $/user** | ARPU $/user | **Gross margin** |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1K | 280 (idle baseline: 2 spot nodes, db.t4g.medium) | 2 | 20 (20k emails → Pro 50k) | 302 | **0.30** | 0.42 | **27 %** |
| 10K | 420 (**est.**: +3 spot nodes, more NAT egress) | 19 | 125 (200k: Pro 100k $35 + 100k overage $90) | 564 | **0.056** | 0.42 | **86 %** |
| 100K | 1 400 (**est.**: 10 nodes, db.r6g.large + Proxy, larger Redis, egress) | 190 | 1 745 (2M at overage list price, an upper bound; a volume plan would be lower) | 3 335 | **0.033** | 0.42 | **92 %** |

**ARPU (assumption to validate with the fake-door, #5):**
- 5 % of active creators on Pro (2 490 ₸ = $5.33) and 1 % on Business (6 990 ₸ = $14.95).
- So ARPU = 0.05 × 5.33 + 0.01 × 14.95 = **$0.42 per active creator per month**.

## What the numbers say
1. **Below about 1K active creators we lose money on fixed infra.** The EKS control plane, NAT and RDS cost $280 even
   at zero traffic. At 1K the margin is thin (27 %) and holds only if 6 % of creators pay. A cheaper pre-PMF option is the
   approved-equivalent k3s on one VM (≈ $40/mo), which would push the 1K margin to about 80 %.
2. **Email, not AI, is the variable cost to watch.** At 100K users it is half the bill. Mitigation: receipts go to
   Telegram by default, and email only for lead magnets. The LLM cost is noise (< $0.002 per user) because drafts are
   rare and Flash-Lite is cheap.
3. **Public-page traffic is almost free.** It is served from the Cloudflare edge and Redis, so origin and DB scale with
   creators' *writes*, not visitors' *reads* (ADR-0002). That is what keeps cost per user falling with scale.

## CAC and payback
- **CAC (assumption):** $2 per activated creator: cold DMs, the concierge pilot, and the referral badge growth loop
  (PRD §6). Replace it with real numbers from the 100-DM experiment (#6).
- **Payback:** CAC / (ARPU × GM).
  - At 10K: 2 / (0.42 × 0.86) ≈ **5.5 months**.
  - At 1K: about 18 months, which is not viable without the cheaper infra in point 1.

## Risk found while costing
`GEMINI_MODEL` defaulted to `gemini-2.0-flash`. Google's
[deprecations page](https://ai.google.dev/gemini-api/docs/deprecations) lists that model with a shutdown date of
2026-06-01. **Fixed in #61:** the default is now `gemini-3.1-flash-lite` (GA), the model priced above. That applies to the API, the eval
runner and the orchestrator. Before the first live AI run, run `pnpm eval:ai --mode live`. The golden-set gate exists for exactly this
model change.

## Sources
- FX: [National Bank of Kazakhstan, official rates](https://nationalbank.kz/en/exchangerates/ezhednevnye-oficialnye-rynochnye-kursy-valyut?date=26.11.2026) (USD 467.52, 2026-12-16)
- Gemini: [ai.google.dev/gemini-api/docs/pricing](https://ai.google.dev/gemini-api/docs/pricing) (Flash-Lite $0.25 / $1.50 per 1M)
- Resend: [resend.com/pricing](https://resend.com/pricing.md) (Free 3k; Pro $20 / 50k, $35 / 100k, $0.90 per 1k over)
