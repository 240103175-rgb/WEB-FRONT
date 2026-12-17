# Load-testing plan (#32, #33)

Tiers: **1K → 5K → 10K → 25K → 50K → 75K → 100K** daily active users. `GET /health`, `/healthz`, and `/readyz` are **never** load-test targets (enforced by `load-testing/lib/config.js`).

## 1. Personas (weights configurable via `PERSONA_WEIGHTS`)
| Persona | Default weight | Script | Flow |
| --- | --- | --- | --- |
| Visitor / buyer (reader) | 60% | `personas/visitor.js` | `GET /v1/public/pages/:handle` (UTM) → `POST /events` (view + click) → 10% check consultation slots → 15% `POST /v1/public/checkout` (Kaspi/Stripe mock, `Idempotency-Key`) → `GET /v1/public/orders/:id` |
| Creator (mutator) | 25% | `personas/creator.js` | Signed `POST /v1/auth/telegram` → `GET /me/page` & `/me/links` → create & delete link (exercises Redis version invalidation) → `GET /me/analytics/summary` |
| Power user | 10% | `personas/power.js` | Multi-window analytics (7d / 30d / 90d) + cursor-paginated `GET /me/orders` (3 pages) & `GET /me/leads` |
| Async heavy | 5% | `personas/async-heavy.js` | Signed Stripe webhook replay (fresh + 25% duplicate idempotency check), verified Telegram webhook, `POST /public/pages/:handle/leads` (Resend mock queue) |
| Browser Web Vitals (hybrid) | overlay | `personas/browser.js` | `k6/browser` Chromium (`390×844` mobile IG viewport) opening `/@handle?utm_source=reels_load` → taps product CTA → measures LCP, FCP, INP |

## 2. Little's Law Derivation (`L = λ × W`)

Assumptions calibrated to KZ Instagram creator-commerce traffic:
- **Peak hour share ($p$):** 15% of daily active users (evening Reels/Stories spike, 20:00–22:00 `Asia/Almaty`).
- **Session duration ($W$):** 120 seconds average user session (browse storefront → inspect products → optional checkout/dashboard edit).
- **User arrival rate ($\lambda_{\text{user}}$):** $\lambda_{\text{user}} = (0.15 \times \text{DAU}) / 3600$ users/s.
- **Concurrent active users ($L$):** $L = \lambda_{\text{user}} \times 120\text{ s}$.
- **Origin RPS (`LOAD_PROFILE=origin`):** $\lceil \lambda_{\text{user}} \times 4 \rceil$ iterations/s (assumes Cloudflare edge serves ~95% of cached HTML GETs while origin serves API reads, beacons, checkouts, and dashboard mutations).
- **Pre-CDN stress RPS (`LOAD_PROFILE=full`):** $\approx 3.5 \times L$ RPS (worst-case direct-to-origin traffic without CDN offload).

| Tier (DAU) | Peak-hour users (15%) | Arrival rate $\lambda_{\text{user}}$ | Little's Law $L = \lambda W$ (VUs) | Origin target (`origin`) | Full pre-CDN (`full`) | Pre-alloc / Max VUs | Browser VUs (`k6/browser`) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **1K** | 150 | 0.042 /s | 5.0 | 2 iter/s | 18 iter/s | 5 / 20 | 2 |
| **5K** | 750 | 0.208 /s | 25.0 | 2 iter/s | 88 iter/s | 25 / 63 | 5 |
| **10K** | 1 500 | 0.417 /s | 50.0 | 2 iter/s | 175 iter/s | 50 / 125 | 10 |
| **25K** | 3 750 | 1.042 /s | 125.0 | 5 iter/s | 438 iter/s | 125 / 313 | 15 |
| **50K** | 7 500 | 2.083 /s | 250.0 | 9 iter/s | 875 iter/s | 250 / 625 | 25 |
| **75K** | 11 250 | 3.125 /s | 375.0 | 13 iter/s | 1 313 iter/s | 375 / 938 | 35 |
| **100K** | 15 000 | 4.167 /s | 500.0 | 17 iter/s | 1 750 iter/s | 500 / 1 250 | 50 |

All numbers above are computed identically in `load-testing/lib/config.js` (`deriveTier()`) and verified by `node load-testing/test-suite.mjs`.

## 3. SLO Thresholds & Mock Safety
- **Target env flag:** `EXTERNAL_APIS_MODE=mock` (swaps Stripe, Telegram, Resend, Gemini for deterministic local fakes; suite refuses to start otherwise).
- **SLOs enforced by `load-testing/suite.js`:**
  - Server 5xx error rate `< 1%` (`409` slot contention is expected invariant I3 and tracked separately via `silteme_checkout_conflicts_409`).
  - Cached public page API p95 `< 150 ms`.
  - Overall API p95 `< 300 ms`; Checkout p95 `< 800 ms`.
  - Core Web Vitals (Chromium): `LCP p75 < 2500 ms`, `FCP p75 < 1800 ms`, `INP p75 < 200 ms`.
- **Automated analysis:** `./load-testing/run-tier.sh` exports `summary.json` and runs `.agents/skills/load-test-bottleneck-analyzer/scripts/analyze.mjs` after every tier.

Parameters: `TIER`, `LOAD_PROFILE`, `RAMP`, `HOLD`, `COOLDOWN`, `ARRIVAL_RATE`, `PERSONA_WEIGHTS`, `BASE_URL`, `API_URL`, `ENABLE_BROWSER`, `BROWSER_VUS`, `EXTERNAL_APIS_MODE`.
