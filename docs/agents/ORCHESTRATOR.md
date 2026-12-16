# Orchestrator graph

```mermaid
flowchart LR
    Intake["1. Intake & Necessity Validator"] -->|Rejected / Clarify| UserReply["Ask / Push Back (Telegram)"]
    Intake -->|Approved| PM["2. PM & Spec Agent<br/>creates labeled issue, updates PRD/openapi"]
    PM --> EngRev["3. Architect / Eng Review"]
    EngRev --> Dev["4. Dev Agent<br/>Claude Code headless in git worktree"]
    Dev --> QA["5. QA + Red-team Agent<br/>lint, typecheck, unit, int, contract, E2E, semgrep"]
    QA -->|Fail & budget left (max 3)| Dev
    QA -->|Budget exhausted| Escalate["Escalate to human"]
    QA -->|Pass| DeployDev["6. PR + deploy dev.silteme.kz<br/>reply preview URL + cost"]
    DeployDev -->|Human approval| DeployProd["7. Promote to prod"]
```

Budgets: 3 Dev↔QA loops, 400k tokens, $3 per run. State persisted in Postgres (`orchestrator_runs`, `orchestrator_steps`); run traces exported to `docs/agents/runs/`. FinOps: `docs/agents/finops.md` ($/feature).
