# Silteme Load-Testing Suite (`load-testing/`) — #32

Hybrid **k6 protocol + k6/browser Chromium** load simulation across 7 tiers (`1K → 100K` users) with 4 configurable weighted personas and automated bottleneck analysis.

## Prerequisites
1. Seed test creators/storefronts in target env:
   ```bash
   SEED_PAGES=100 pnpm db:seed   # creates @demo + @loadtest_0001..@loadtest_0100
   ```
2. Ensure `EXTERNAL_APIS_MODE=mock` on the target API/worker (safety guard refuses `live` unless `ALLOW_LIVE_EXTERNAL=true`).
3. Never target `/health`, `/healthz`, or `/readyz` (enforced in `lib/config.js`).

## Quick Start

```bash
# 1. Verify Little's Law config, safety guards, and analyzer parity (no k6 binary needed)
node load-testing/test-suite.mjs

# 2. Fast 20s smoke check across all 4 personas
API_URL=http://localhost:4000 BASE_URL=http://localhost:3000 EXTERNAL_APIS_MODE=mock \
  k6 run load-testing/smoke.js

# 3. Run a single tier with hybrid k6/browser Chromium VUs + automatic bottleneck report
TIER=10K ENABLE_BROWSER=true API_URL=https://api.dev.silteme.kz BASE_URL=https://dev.silteme.kz \
  ./load-testing/run-tier.sh

# 4. Run all 7 tiers sequentially (1K -> 100K)
TIER=ALL ENABLE_BROWSER=true API_URL=https://api.dev.silteme.kz BASE_URL=https://dev.silteme.kz \
  ./load-testing/run-tier.sh
```

## Parameters
| Env var | Default | Description |
| --- | --- | --- |
| `TIER` | `1K` | `1K`, `5K`, `10K`, `25K`, `50K`, `75K`, `100K` (or `ALL` in `run-tier.sh`) |
| `LOAD_PROFILE` | `origin` | `origin` (post-CDN API RPS) or `full` (pre-CDN stress RPS) |
| `RAMP` / `HOLD` / `COOLDOWN` | `30s` / `2m` / `15s` | Ramping arrival-rate stages |
| `ARRIVAL_RATE` | tier default | Override total iterations/sec |
| `PERSONA_WEIGHTS` | `visitor:60,creator:25,power:10,async:5` | Normalized persona weights |
| `BASE_URL` / `API_URL` | `http://localhost:3000` / `:4000` | Web (browser) and API (protocol) targets |
| `ENABLE_BROWSER` | `false` | Adds `k6/browser` Chromium mobile VUs measuring LCP / FCP / INP |
| `BROWSER_VUS` | tier default (`2`–`50`) | Override Chromium VU count |
| `EXTERNAL_APIS_MODE` | `mock` | Safety switch preventing accidental Stripe/Telegram/Resend charges |

See [`docs/load-testing/PLAN.md`](../docs/load-testing/PLAN.md) for Little's Law derivation per tier and [`docs/load-testing/REPORT.md`](../docs/load-testing/REPORT.md) for measured results.
