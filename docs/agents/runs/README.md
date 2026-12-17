# Live orchestrator runs (phone → dev)

First live runs of `orchestrator/` driven from Telegram (@sdusilteme_bot, allow-listed chat only) on 2026-12-17, with real Claude Code (`claude` CLI) and `gh` on a team laptop. Bot tokens are redacted from the logs.

| Run | Request (from the phone) | Path through the graph | Tokens / $ | Outcome |
| --- | --- | --- | --- | --- |
| [`run-20261217174911-e0d9b1aa`](run-20261217174911-e0d9b1aa.jsonl) | "Seller dashboard" | intake → **reply** | 39 169 / $0.32 | ✅ Intake refused to guess and asked which change (new section, bug or redesign). No issue or code for a vague request |
| [`run-20261217175726-5ca5013a`](run-20261217175726-5ca5013a.jsonl) | "Add a second button to the 404 page: «Өз бетіңді жаса · Создать свою страницу» → /login, kk + ru, primary style, plus a Playwright E2E test" | intake → **pm** (opened issue #88, labeled `phone-triggered`) → **escalate** | 440 528 / $0.67 | ⚠️ Escalated to the phone by the **token budget** (400 000) |

## What the escalation showed
The budget guard worked as designed: it stopped the run and told the phone. But the default limit does not fit real Claude Code. `tokensOf()` counts `cache_read_input_tokens`, and a PM step that reads the repo re-reads cached context many times: **401 156 tokens cost only $0.55**. The `$3` cost cap is the meaningful guard.

**Change:** the bot now runs with `ORCH_MAX_TOKENS=4000000` (env, no code change); `maxUsd` stays at $3. Follow-up: count cache reads separately (or weight them by price) in `tokensOf()` so the token cap means fresh tokens.
