# gstack /review: PR #56 (AI golden-set evals, #20)

**Skill:** gstack `review` ([vendored](../../../.agents/skills/vendor/gstack-review/SKILL.md)). Default inline mode:
0 subagents, run by the Claude Code agent on 2026-12-17 against `origin/main...feat/20-ai-golden-evals`.
The gstack helpers are missing, so the checklist was applied by hand.

**Base coverage:** fresh (`origin/main` fetched).
**Diff:** 13 files, about 570 lines. It covers `apps/api/evals/**`, `gemini.ts` sanitizer, tests, CI and knip.

## Critical pass
| ID | Severity | Finding | Evidence | Status |
| --- | --- | --- | --- | --- |
| R-1 | **CRITICAL** (verified behavioral defect) | The new emoji cap ran `.replace(/\s{2,}/g, ' ')` on **every** bio, so a multi-line bio collapsed to one line even when no emoji was removed. That is a silent change to model output | `gemini.ts` `capEmoji`. Repro: `'Сабындар 🌿\n\nАлматы 🚚 ✨ 📦'` gave `'Сабындар 🌿 Алматы 🚚'` | **Fixed in 0376597.** Regression test written first and confirmed failing, then green |

## Informational
| ID | Finding | Disposition |
| --- | --- | --- |
| R-2 | A ZWJ emoji sequence (👨‍👩‍👧) counts as several pictographs. The cap can leave a dangling ZWJ | Accepted. Rare in seller bios, and the eval would flag it. TODO if it is ever seen |
| R-3 | `MIN_PLAUSIBLE_PRICE_KZT = 100` rejects a real 50 ₸ item | Accepted. No KZ storefront item in the PRD's ICP is under 100 ₸. The seller can still type the price manually |
| R-4 | Live eval: 30 sequential cases × (15 s timeout + 1 retry) can approach the 15-minute job timeout if Gemini is degraded | Accepted. The job fails loudly, it is not silent |
| R-5 | `payment-invariants-reviewer` flagged `amount_minor / 100` in `checks.ts:63` | Justified. It is a comparison against whole-tenge prices from the source text. A non-integer would not match the set and is counted as invented (fail-safe) |

## Result
1 critical finding, fixed before merge. 4 informational. Status after the fix: `clean`.
