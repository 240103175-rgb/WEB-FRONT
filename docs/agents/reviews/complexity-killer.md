# gstack /complexity-killer: Chesterton's-fence audit of gates and process

**Skill:** gstack `complexity-killer` ([vendored](../../../.agents/skills/vendor/gstack-complexity-killer/SKILL.md)).
**Run:** 2026-12-17, by the Claude Code agent, for issue #22. The run is strictly read-only, as the skill's hard gate
requires.

**Data sources:**
- `.github/workflows/*`.
- The last 100 Actions runs.
- `git log --since=30.days` churn.
- `AGENTS.md` and `CLAUDE.md` (the always-loaded instructions).
- `pnpm deadcode` (knip) output.

The binary is not installed, so the audit was done by hand.

| Candidate | Cost (provenance) | Harm uniquely prevented | Disposition | Reverse |
| --- | --- | --- | --- | --- |
| gitleaks full-history job | 7 s/run (measured) | A leaked secret in a **public** repo. tier1_irreversible | **KEEP** | — |
| semgrep (7 repo rules) | 19 s/run (measured) | PII in logs, raw SQL, webhook-parse-before-verify. tier1 | **KEEP** | — |
| Trivy CRITICAL gate ×3 images | ~40 s/image, in parallel (measured) | Shipping a known-exploitable base image. tier2 | **KEEP** | — |
| e2e Playwright | 80 s/run, the long pole (measured) | Checkout and storefront regressions that unit tests miss | **KEEP** | — |
| `pnpm deadcode` (knip, `--no-exit-code`) | ~10 s/run (estimated) | Nothing today: it never fails, and **16 of its 16 "unused files" are false positives** (k6 scripts, skill helper scripts, `presentation/build-pdf.mjs` are entrypoints knip does not know) | **NARROW, applied in #61** | Added the globs as knip `entry`, set `ignoreExportsUsedInFile`, removed the one truly dead export (`UpstreamUnavailable`), and dropped `--no-exit-code`. knip now exits 0 on main and exits 1 when a dead file is added (checked locally). Revert: `git revert` the knip.json commit |
| AGENTS.md always loaded (3.9 KB ≈ 1k tokens/agent turn) | structural | Folder boundaries, money invariants, test commands | **KEEP** (already short) | — |
| 13 vendored gstack/anthropic skills (~3k lines) | 0 runtime cost: loaded on demand | Review depth on demand | **KEEP**. Usage evidence is in SKILLS_INVENTORY.md | — |
| `terraform plan` on PRs | skipped without AWS (measured 0) | An unreviewed infra diff. tier1 (prod DB) | **KEEP** | — |
| Churn hot spot: `apps/web/components` (19 files / 30 d) | measured | — | **UNKNOWN.** The churn comes from the #42 redesign. It is not a complexity signal yet | — |

```
COMPLEXITY_KILLER: candidates=9 keep=7 narrow=1 remove=0 unknown=1 sources=workflows,actions_runs(100),git_churn(30d),instructions,knip mode=read-only
```
