# gstack /ci-audit: GitHub Actions speed, waste and safety

**Skill:** gstack `ci-audit` ([vendored](../../../.agents/skills/vendor/gstack-ci-audit/SKILL.md)).
**Run:** 2026-12-17, by the Claude Code agent, for issue #22.

The `gstack-ci-audit` binary is not installed. The static checks (`CI-06`, `CI-10`, `CI-11`, `CI-12`, `CI-14`) were
worked by hand against `.github/workflows/*.yml`. The runtime checks (`CI-07`, `CI-13`) use the last 100 runs from
the GitHub API (`gh api repos/Kulynym/WEB-FRONT/actions/runs`). This run is report-only, as the skill's hard gate
requires.

## Measured
| Workflow | Runs | Success | Cancelled | Failure | p50 wall |
| --- | --- | --- | --- | --- | --- |
| ci | 22 | 12 | 7 | 3 | 85 s |
| terraform | 4 | 4 | 0 | 0 | 32 s |
| deploy-dev | 5 | 0 | 0 | 0 | skipped: no AWS vars yet |

Critical path of a green `ci` run on `main`, from the `4c45cbd` jobs:

| Job | Wall time | Note |
| --- | --- | --- |
| e2e | 80 s | **Long pole** |
| verify | 62 s | |
| build+Trivy (api) | 57 s | |
| build+Trivy (web) | 37 s | |
| build+Trivy (worker) | 36 s | |
| semgrep | 19 s | |
| gitleaks | 7 s | |
| helm | 6 s | |

All jobs run in parallel, so wall time ≈ e2e.

## Findings
| ID | Severity | Finding | Evidence | Recommendation |
| --- | --- | --- | --- | --- |
| CI-07 | medium | 10/22 `ci` runs (45 %) were cancelled or failed. The threshold is 15 % | runs API | The 7 cancels come from `concurrency: cancel-in-progress` during stacked-PR rebases and retargets. That is intended and costs nothing. The 3 failures were the `trivy-action@0.28.0` tag and the `pnpm dlx` redocly call, both already fixed in #49. **No action**, but re-measure after the stack is gone |
| CI-11 | medium | `_deploy.yml` jobs `build` and `rollout`, and `deploy-prod.yml` `guard`, have no `timeout-minutes` (a hung `helm --wait` burns up to 6 h) | `_deploy.yml:21,59`, `deploy-prod.yml:20` | **Applied in #61:** `timeout-minutes: 30` on build and rollout, `5` on guard |
| CI-10 | info | `secrets` job uses `fetch-depth: 0` | `ci.yml:83` | **Waived:** gitleaks scans the full history on purpose (requirement: zero leaked secrets in the repo) |
| CI-14 | low | `npx --yes @redocly/cli@1` downloads on every run (~5 s, uncached) | `ci.yml:36` | Add `@redocly/cli` as a pinned devDependency so the pnpm cache covers it |
| CI-12 | pass | Lint/typecheck are not serialized behind heavy jobs. `verify` runs them first and in parallel with e2e and images | — | — |
| CI-06 | pass | PR `concurrency` is set on ci, deploy-dev and deploy-prod | `ci.yml:11` | — |
| CI-13 | pass | No job has p50 > 90 s | — | — |

```
CI_AUDIT: mode=static+runtime(manual) workflows=5 findings=3 (medium=2 low=1) waived=1 wall_p50=85s long_pole=e2e caveat=estimated_minutes_only
```
