# Project skills

Custom agent skills for Silteme. Each folder holds a `SKILL.md` (front-matter `name` and `description` are the trigger) plus runnable `scripts/`.

| Skill | Trigger | Script |
| --- | --- | --- |
| [contract-drift-auditor](contract-drift-auditor/SKILL.md) | changes to routes, openapi.yaml or api-client | `node .agents/skills/contract-drift-auditor/scripts/audit.mjs` (exit 1 on drift) |
| [payment-invariants-reviewer](payment-invariants-reviewer/SKILL.md) | changes to orders, payments, bookings, webhooks or downloads | `node .agents/skills/payment-invariants-reviewer/scripts/scan.mjs <base>` |
| [load-test-bottleneck-analyzer](load-test-bottleneck-analyzer/SKILL.md) | after any k6 run or an SLO miss | `node .agents/skills/load-test-bottleneck-analyzer/scripts/analyze.mjs <summary.json>` |

Claude Code: symlink or copy a folder into `.claude/skills/` to load it automatically. Codex and other agents read this file through AGENTS.md.
