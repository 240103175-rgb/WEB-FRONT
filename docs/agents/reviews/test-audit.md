# gstack /test-audit: test value sweep

**Skill:** gstack `test-audit` ([vendored](../../../.agents/skills/vendor/gstack-test-audit/SKILL.md)).
**Run:** 2026-12-17, by the Claude Code agent, for issue #22. Scope: whole repo minus `.agents/` (23 test files).

The session is headless, so the skill is **hard report-only**: nothing is retired. The gstack helpers are missing, so
the Step 2 mechanical pre-filter was run as plain shell, exactly as written in the skill.

## Step 2 shortlist
| Lead | File | Verdict |
| --- | --- | --- |
| NO_ASSERTION | `apps/api/test/helpers.ts` | Not a test. It is a shared fixture, so **not a candidate** |
| EXPORT_LIST | `apps/web/lib/i18n.test.ts` (`Object.keys(kk)` = `Object.keys(ru)`) | **Keep (retention bar: config contract).** AGENTS.md requires every UI string in kk and ru. This is the only guard |
| EXPORT_LIST | `apps/api/test/contract/openapi.test.ts` | **Keep:** public API contract (responses validated against `openapi.yaml`) |
| EXPORT_LIST | `apps/api/test/integration/seller.test.ts`, `apps/web/e2e/*.spec.ts` | `Object.keys` is used for request building, not as an asserted list. **False lead** |
| NEAR_DUPLICATE | — | None (cksum of whitespace-stripped files) |
| SOURCE_GREP | — | None |

## Manual pass on the biggest suites
- **`engine.test.ts` (15 tests):** each test covers a different edge (budget stop, crash resume, retry cap, human
  gate). No two tests assert the same contract.
- **`checkout.test.ts` (11 tests):** idempotency replay, double confirm, slot double-sell, expired order. Each maps to
  an AGENTS.md domain invariant, so each meets the retention bar.
- **`screens.spec.ts`:** a screenshot generator that only runs with `SCREENS=1`. It is not dead: it was used today to
  regenerate `docs/design/*.png`.

## Result
**0 retirement candidates.** The skill treats this as a valid result. The suite is lean: 120+ tests, and every test
traced to an invariant or a contract.

**Gap found instead (new-test value bar):** nothing tests that a failed ISR revalidation is visible. That is eng-review
finding E-1 (`docs/product/eng-review.md`).

```
TEST_AUDIT: files=23 shortlisted=6 candidates=0 retired=0 suppressed=0 mode=report-only(headless)
```
