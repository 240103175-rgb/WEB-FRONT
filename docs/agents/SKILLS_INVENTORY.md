# Skills inventory

13 open-source skills vendored from GitHub (see [.agents/skills/vendor/README.md](../../.agents/skills/vendor/README.md) for pinned commits and licenses) and 3 custom skills.

**Evidence rule:** a row says *used* only when it links to a PR, a log or an artifact that the skill produced.
Rows that are installed but not yet used say so. Nothing here is back-filled.

## Open-source skills (GitHub)
| # | Skill | Source | Purpose in Silteme | Status / evidence |
|---|---|---|---|---|
| 1 | gstack `office-hours` | garrytan/gstack | wedge / ICP pressure test with the founder | installed — needs a founder session (interactive) |
| 2 | gstack `plan-ceo-review` | garrytan/gstack | scope challenge of PRD | installed |
| 3 | gstack `plan-design-review` | garrytan/gstack | UX review of storefront + checkout | installed |
| 4 | gstack `plan-eng-review` | garrytan/gstack | architecture review of new subsystems | **used** on #24 (runner profile, degraded mode): [orchestrator-eng-review.md](reviews/orchestrator-eng-review.md). Led to the complexity refactor of `cli.ts`, `git.test.ts`, and tasks T1–T4 |
| 5 | gstack `review` | garrytan/gstack | pre-merge diff review | installed |
| 6 | gstack `qa` | garrytan/gstack | browser QA of dev env | installed |
| 7 | gstack `ci-audit` | garrytan/gstack | GitHub Actions speed / cost / safety | installed |
| 8 | gstack `complexity-killer` | garrytan/gstack | dead code + complexity | installed |
| 9 | gstack `test-audit` | garrytan/gstack | weak / redundant tests | installed |
| 10 | gstack `document-release` | garrytan/gstack | README / CHANGELOG sync on release | installed |
| 11 | anthropic `webapp-testing` | anthropics/skills | Playwright E2E of local servers | installed |
| 12 | anthropic `frontend-design` | anthropics/skills | storefront visual quality | installed |
| 13 | anthropic `skill-creator` | anthropics/skills | authoring/evaluating our custom skills | installed |

## Custom skills ([.agents/skills/](../../.agents/skills/))
| Skill | Trigger | Status / evidence |
|---|---|---|
| `contract-drift-auditor` | changes to routes, openapi.yaml, api-client | **used** on #44: found 2 undocumented mock-storage routes and its own blind spots (`scope.post`, `*` wildcard). Both fixed in #22 → [before](evidence/contract-drift-44-before.txt) / [after](evidence/contract-drift-44-after.txt) |
| `payment-invariants-reviewer` | orders, payments, bookings, webhooks, downloads | **used** on #44: 6 items, each justified in [payment-invariants-44.md](evidence/payment-invariants-44.md) |
| `load-test-bottleneck-analyzer` | after a k6 run | installed — first use with the #32 suite |
