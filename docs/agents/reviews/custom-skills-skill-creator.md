# anthropic /skill-creator: review of the 3 custom skills

**Skill:** anthropic `skill-creator` ([vendored](../../../.agents/skills/vendor/anthropic-skill-creator/SKILL.md)).
**Run:** 2026-12-17, by the Claude Code agent, for issue #23 and #22. It used the skill's "already have a draft →
eval/iterate" path.

## Static check against the skill's anatomy rules
| Rule (skill-creator) | contract-drift-auditor | payment-invariants-reviewer | load-test-bottleneck-analyzer |
| --- | --- | --- | --- |
| `name` + `description` in frontmatter | ✅ | ✅ | ✅ |
| Description says *when* and is "pushy" (names files and triggers) | ✅ names routes, openapi.yaml, api-client | ✅ names 6 files plus "stock, downloads" | ✅ "after any k6 run … or when p95 misses an SLO" |
| Body < 500 lines, progressive disclosure | ✅ 39 | ✅ 41 | ✅ 38 |
| Deterministic work lives in `scripts/` | ✅ `audit.mjs` | ✅ `scan.mjs` | ✅ `analyze.mjs` |
| Trigger eval set (should and should-not) | **added** `evals/trigger-evals.json` (8) | **added** (8) | **added** (8) |

## Iteration from real use (the eval/iterate loop)
- **payment-invariants-reviewer, run on PR #56:** it reported 3 items. Two were false positives: `toFixed()` on a pass
  rate and on a latency, which are not money.
  - **Change:** the `MONEY` rule now requires a money word (`amount|price|money|total|tiyn|kzt`) on the same
    statement as `toFixed(`.
  - **Result:** 3 → 1 item on the same diff, and the remaining item was a true positive that needed a justification.
  - Evidence: [before](../evidence/payment-invariants-20-before.txt) / [after](../evidence/payment-invariants-20-after.txt).
  - A unit check of the new regex: `total.toFixed(2)` and `(amount / 100).toFixed(2)` are flagged;
    `passRate.toFixed(1)` and `p95.toFixed(0)` are not.
- **contract-drift-auditor, on `main` 4c45cbd:** `spec ops: 32, api handlers: 32 · PASS`
  ([log](../evidence/contract-drift-main-4c45cbd.txt)).
- **load-test-bottleneck-analyzer:** not run. It needs a real k6 `summary.json`, and there is no cluster yet (#33). Its
  status stays *installed*.

## Not done (honest)
The skill's description optimiser (`run_loop.py`: 60/40 train/test, 3 runs per query) needs the `claude` CLI, which is
not installed in this environment. The eval sets are written, so the optimiser can run as is on a machine that has
the CLI.
