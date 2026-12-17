# Read-Only AI On-Call Responder (`orchestrator/src/oncall/`) — #31

Receives firing SLO alerts from Alertmanager or Grafana Unified Alerting, gathers a PII-redacted evidence packet from Prometheus, Loki, Tempo and Git in parallel, correlates the suspected root cause with recent commits/diffs, and sends an actionable HTML summary to the team Telegram chat in **< 2 minutes**.

```mermaid
flowchart LR
  P[Prometheus / Grafana<br/>eval 15s, for 1m] -->|group_wait 10-15s| AM[Alertmanager]
  AM -->|direct fallback| TG[Team Telegram Chat]
  AM -->|POST /webhook/alertmanager<br/>Bearer secret| OC[AI On-Call Responder<br/>strictly read-only]
  OC -.read-only 4s.-> PR[Prometheus API]
  OC -.read-only 4s.-> LK[Loki API + PII redactor]
  OC -.read-only 4s.-> TP[Tempo API]
  OC -.read-only 5s.-> GT[git log / diff]
  OC -->|grounded triage| LLM[Gemini / Heuristic fallback]
  OC -->|evidence packet HTML| TG
```

## Alert Latency Budget (< 2 min SLA)
| Stage | Budget | Configured value |
| --- | --- | --- |
| Prometheus evaluation | ≤ 15 s | `evaluation_interval: 15s` |
| Alert `for:` window | ≤ 60 s | `for: 1m` (`30s` for `ServiceDown`) |
| Alertmanager `group_wait` | ≤ 15 s | `10s` critical / `15s` warning |
| Parallel telemetry + git fetch | ≤ 6 s | 4 s per upstream timeout (`Promise.all`) |
| Triage synthesis + Telegram post | ≤ 10 s | 8 s LLM timeout → instant heuristic fallback |
| **Total end-to-end** | **< 120 s** | **~95–106 s** |

## Safety Guarantees
1. **Strictly read-only:** Every port (`MetricsReader`, `LogsReader`, `TracesReader`, `GitReader`) has only read methods. The responder holds no Kubernetes write credentials, no GitHub push token, and never invokes mutating commands.
2. **Defense-in-depth PII scrubbing:** `redactPii()` strips `+7...` phone numbers, emails, Bearer/JWT tokens, Stripe keys, Telegram tokens, and `?token=` query params before any text reaches the LLM or Telegram.
3. **Graceful degradation:** Alertmanager fans out to direct Telegram **and** the AI responder in parallel. If Prometheus, Loki, Tempo, or Gemini fails, the responder still delivers a partial evidence packet with heuristic root-cause correlation.
4. **Storm protection:** Shared secret authentication (`timingSafeEqual`) + per-fingerprint 5-minute cooldown deduplication.

## Commands
```bash
# Run a local read-only triage drill (queries real git history + simulated SLO metrics)
pnpm --filter @silteme/orchestrator oncall simulate

# Run the webhook server (default :4100)
ONCALL_WEBHOOK_SECRET=... TELEGRAM_ONCALL_BOT_TOKEN=... TELEGRAM_ONCALL_CHAT_ID=... \
  pnpm --filter @silteme/orchestrator oncall serve
```
