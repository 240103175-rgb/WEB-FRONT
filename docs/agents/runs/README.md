# Live orchestrator runs (phone → dev)

First live runs of `orchestrator/` driven from Telegram (@sdusilteme_bot, allow-listed chat only) on 2026-12-17, with real Claude Code (`claude` CLI) and `gh` on a team laptop. Bot tokens are redacted from the logs.

| Run | Request (from the phone) | Path through the graph | Tokens / $ | Outcome |
| --- | --- | --- | --- | --- |
| [`run-20261217174911-e0d9b1aa`](run-20261217174911-e0d9b1aa.jsonl) | "Seller dashboard" | intake → **reply** | 39 169 / $0.32 | ✅ Intake refused to guess and asked which change (new section, bug or redesign). No issue or code for a vague request |
| [`run-20261217175726-5ca5013a`](run-20261217175726-5ca5013a.jsonl) | "Add a second button to the 404 page: «Өз бетіңді жаса · Создать свою страницу» → /login, kk + ru, primary style, plus a Playwright E2E test" | intake → **pm** (opened issue #88, labeled `phone-triggered`) → **escalate** | 440 528 / $0.67 | ⚠️ Escalated to the phone by the **token budget** (400 000) |
| [`run-20261217180623-b7fdd9a9`](run-20261217180623-b7fdd9a9.jsonl) | Same 404 request, re-sent after raising the token cap | intake → pm (issue **#94**, spec on `feat/94-…`) → eng_review → **dev** (Claude Code in a worktree) → **qa** (pass in **1 loop**) → deploy_dev → await_approval | 3 146 038 / **$2.75** (intake 0.13, pm 0.54, eng 0.60, dev 1.15, qa 0.33) | ✅ **PR #95** opened by the agent (`Closes #94`, labels `ai-agent`, `phone-triggered`, `e2e-test`): `NotFoundView.tsx` + Playwright E2E + PRD/ACCEPTANCE. ~8 min phone → PR |

## What the escalation showed
The budget guard worked as designed: it stopped the run and told the phone. But the default limit does not fit real Claude Code. `tokensOf()` counts `cache_read_input_tokens`, and a PM step that reads the repo re-reads cached context many times: **401 156 tokens cost only $0.55**. The `$3` cost cap is the meaningful guard.

**Change:** the bot now runs with `ORCH_MAX_TOKENS=4000000` (env, no code change); `maxUsd` stays at $3. Follow-up: count cache reads separately (or weight them by price) in `tokensOf()` so the token cap means fresh tokens.

## Honest gaps found by the live run (`run-…b7fdd9a9`)
- **"Ready on dev" was reported, but nothing was deployed.** `deploy_dev` dispatched `deploy-dev.yml` (GitHub run at 18:14:09Z), and the workflow **skipped** because the repo has no AWS deploy variables yet (`AWS_ROLE_ARN`, `EKS_CLUSTER`, …). The node treats a successful dispatch as a successful deploy. **Fixed in PR #97 (#96)**: the node now waits for the workflow conclusion and escalates on `skipped`/`failure` (regression tests in `orchestrator/test/engine.test.ts`).
- The reply used the default `ORCH_DEV_URL` (`https://dev.silteme.kz`, the old placeholder domain). PR #97 also makes `https://dev.silteme.org.kz` the default.
- Prod approval (`/approve`) was **not** sent: with the same missing variables it would only dispatch a skipped workflow.
