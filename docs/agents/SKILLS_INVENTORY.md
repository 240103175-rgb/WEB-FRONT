# Skills inventory

13 open-source skills vendored from GitHub (see [.agents/skills/vendor/README.md](../../.agents/skills/vendor/README.md) for pinned commits and licenses) and 3 custom skills.

**Evidence rule:** a row says *used* only when it links to a PR, a log or an artifact that the skill produced.
Rows that are installed but not yet used say so. Nothing here is back-filled.

**Tally (2026-12-17):** 12 of 13 GitHub skills used with linked evidence (only `office-hours` waits for a founder session); 2 of 3 custom skills used (the load-test analyzer waits for a real k6 run, #33).

## Open-source skills (GitHub)
| # | Skill | Source | Purpose in Silteme | Status / evidence |
|---|---|---|---|---|
| 1 | gstack `office-hours` | garrytan/gstack | wedge / ICP pressure test with the founder | installed — needs a founder session (interactive) |
| 2 | gstack `plan-ceo-review` | garrytan/gstack | scope challenge of PRD | **used** on the PRD + V1: [ceo-review.md](../product/ceo-review.md). 5 findings; PRD §5 now marks tiers as not enforced (F-1) |
| 3 | gstack `plan-design-review` | garrytan/gstack | UX review of storefront + checkout | **used**: [design-review.md](../product/design-review.md) (7 passes, 7/10). Led to the dev-overlay and payment-selector fixes |
| 4 | gstack `plan-eng-review` | garrytan/gstack | architecture review of new subsystems | **used** twice: on V1 ([eng-review.md](../product/eng-review.md), E-1 silent ISR failure) and on #24 (runner profile, degraded mode): [orchestrator-eng-review.md](reviews/orchestrator-eng-review.md). Led to the complexity refactor of `cli.ts`, `git.test.ts`, and tasks T1–T4 |
| 5 | gstack `review` | garrytan/gstack | pre-merge diff review | **used** on PR #56: [pr-56-review.md](reviews/pr-56-review.md). Found a critical bug (bios lost line breaks), fixed in 0376597 with a regression test |
| 6 | gstack `qa` | garrytan/gstack | browser QA of dev env | **used** locally (no dev URL yet): [e2e-qa-2026-12-17.md](reviews/e2e-qa-2026-12-17.md), findings Q-1 to Q-3 |
| 7 | gstack `ci-audit` | garrytan/gstack | GitHub Actions speed / cost / safety | **used**: [ci-audit.md](reviews/ci-audit.md). Measured from 100 runs: p50 85 s, e2e is the long pole; 2 medium findings |
| 8 | gstack `complexity-killer` | garrytan/gstack | dead code + complexity | **used**: [complexity-killer.md](reviews/complexity-killer.md). 7 KEEP, 1 NARROW (knip gate: 16/16 false positives) |
| 9 | gstack `test-audit` | garrytan/gstack | weak / redundant tests | **used**: [test-audit.md](reviews/test-audit.md). 23 files, 0 retirement candidates; found the missing test for eng-review E-1 |
| 10 | gstack `document-release` | garrytan/gstack | README / CHANGELOG sync on release | **used** for the 17 Dec release: [document-release.md](reviews/document-release.md). Fixed a wrong quickstart (no compose file), PgBouncer → RDS Proxy, added quality gates |
| 11 | anthropic `webapp-testing` | anthropics/skills | Playwright E2E of local servers | **used**: 6/6 E2E green locally and design screenshots regenerated ([e2e-qa-2026-12-17.md](reviews/e2e-qa-2026-12-17.md), `docs/design/*.png`) |
| 12 | anthropic `frontend-design` | anthropics/skills | storefront visual quality | **used**: checkout payment selector restyled to the page accent (design-review Pass 5), verified in the retaken `checkout-sheet-mobile.png` |
| 13 | anthropic `skill-creator` | anthropics/skills | authoring/evaluating our custom skills | **used**: [custom-skills-skill-creator.md](reviews/custom-skills-skill-creator.md). Trigger evals for all 3 custom skills; cut the payment scanner's false positives from 3 to 1 |

## Custom skills ([.agents/skills/](../../.agents/skills/))
| Skill | Trigger | Status / evidence |
|---|---|---|
| `contract-drift-auditor` | changes to routes, openapi.yaml, api-client | **used** on main 4c45cbd: 32/32 ops match ([log](evidence/contract-drift-main-4c45cbd.txt)). **Used** on #44: found 2 undocumented mock-storage routes and its own blind spots (`scope.post`, `*` wildcard). Both fixed in #22 → [before](evidence/contract-drift-44-before.txt) / [after](evidence/contract-drift-44-after.txt) |
| `payment-invariants-reviewer` | orders, payments, bookings, webhooks, downloads | **used** on #44: 6 items, each justified in [payment-invariants-44.md](evidence/payment-invariants-44.md). **Used** on #56: 3 → 1 item after a rule fix ([before](evidence/payment-invariants-20-before.txt) / [after](evidence/payment-invariants-20-after.txt)) |
| `load-test-bottleneck-analyzer` | after a k6 run | **used** 2026-12-17 on 11 real local k6 runs (1K–100K + tuning experiments): `docs/load-testing/evidence/2026-12-17-local/*/analysis.txt`. Its Little's Law output (443 vs 9.6 in flight) pinned the single-process saturation; its error verdict counts 429s as errors, so the report splits out 5xx (#33) |
