# Load-testing plan

Tiers: **1K → 5K → 10K → 25K → 50K → 75K → 100K** users. `GET /health` is never a target.

## Personas (weights configurable)
| Persona | Weight | Flow |
|---|---|---|
| Visitor/buyer (reader) | 60% | open /@handle from IG (UTM) → scroll → click product → 15% start checkout (mocked payments) |
| Creator (mutator) | 25% | login (test token) → edit link/product → view analytics |
| Power user | 10% | analytics with date filters, orders list pagination |
| Async heavy | 5% | Stripe/Telegram webhook replay (signed test payloads), lead capture → Resend mock |

## Little's Law
Concurrent VUs = arrival rate × session duration. E.g. 100K daily-active → peak hour 15% = 15K users/h ≈ 4.2 users/s × 120 s session ≈ 500 concurrent VUs → ~3–5 RPS/VU incl. assets → ~2K RPS origin before CDN. Fill exact numbers per tier in REPORT.md.

## Hybrid
k6 protocol VUs for the bulk + k6/browser Chromium VUs (e.g. 20–50) measuring LCP/FCP/INP at every tier. `EXTERNAL_APIS_MODE=mock` in target env.

Parameters: `TIER`, `RAMP`, `ARRIVAL_RATE`, `PERSONA_WEIGHTS`, `BASE_URL`.
