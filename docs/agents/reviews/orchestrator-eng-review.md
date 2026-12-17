# Eng review: orchestrator (#24)

**Skill:** gstack `plan-eng-review` ([vendored](../../../.agents/skills/vendor/gstack-plan-eng-review/SKILL.md), commit `05aef1c`).
Run in its **runner profile** (`sections/checklist.md`), the unattended mode meant for headless agents, by the
Claude Code agent that wrote the code (2026-12-17). The gstack binaries are not installed, so this follows the
skill's documented degraded mode:
- Reality rows are worked by hand, with receipts.
- No telemetry, brain cache or review log.
- No web research.

**Target:** `orchestrator/src/*` plus `docs/agents/ORCHESTRATOR.md` (code target, branch `feat/24-orchestrator`).

## Scope Challenge
**A. Assess**
- **What already solves it:**
  - The repo already has every gate the QA node needs as `pnpm` scripts (`package.json`).
  - `gh` covers issues, PRs and workflow dispatch.
  - `git worktree` covers isolation.
  - Claude Code's `-p --output-format json` reports `total_cost_usd` and token usage.
  - Nothing is rebuilt that these already provide.
- **Minimum change:** a state machine plus persistence plus ports. Temporal, LangGraph and queues were not added.
- **Complexity:** 8 source files, 2 test files, no new services. This hits the gate's 8-file threshold, so the structure question applies:
  - **Original arrangement:** types / engine / nodes / prompts / store / adapters / fakes / finops / cli.
  - **Smaller arrangement:** merge prompts into nodes, and fakes into tests.
  - **Unattended AUTO_DECIDE keeps the original.** Prompts are edited by non-engineers, and the fakes are reused by `--dry-run`. Both arrangements keep the same features and contracts.
- **Result:** scope accepted as-is.

**Reality rows** (manual, degraded mode)
```
REALITY: premise-table pass    claude -p --output-format json returns total_cost_usd + usage → parsed in adapters.ts parseClaudeJson; covered by test "Claude Code adapter parsing"
REALITY: already-done  pass    no orchestrator existed: orchestrator/.gitkeep only on feat/22 (git show feat/22-github-skills:orchestrator)
REALITY: surface-check finding `--permission-mode plan` / `acceptEdits` and `--allowedTools` are assumed from Claude Code docs, not exercised here (claude CLI not installed on this box) → T4
REALITY: binding-decisions pass ADR-0001 (TypeScript, OpenAPI-first) respected; AGENTS.md loop budget 3 / 400k / $3 = DEFAULT_BUDGET engine.ts
REALITY: numbers       pass    budgets are config, not estimates; no perf numbers claimed
REALITY: deferred-asks finding issue #24 asks for run traces and $/feature from real runs; none recorded yet → ORCHESTRATOR.md "Status (honest)"
REALITY: pr-count      pass    one PR for #24; phone pipeline is #25 (separate PR)
```

## 1. Architecture
**Two shapes (design-twice).** The orchestrator is a new module, so a second shape was compared:
- **A (chosen): node functions return `{to, patch}`, one engine owns state, persistence and budgets.**
- **B: Temporal workflow with activities.** Durable for free, but it needs a Temporal server in the cluster, and a TS workflow sandbox that cannot `spawn` agents directly.
- **Depth argument:** A hides persistence, budgets and tracing behind a one-call interface (`advance(state, ports, store)`). Nodes never see the store. B would spread the same knowledge across workflow, activities and infra. A wins on depth for the size of this system, and B stays the upgrade path if runs ever need multi-day timers.

**Red flags screened**
| # | Flag | Finding | Disposition |
|---|---|---|---|
| 5 | Split ownership | `pm` and `deploy_dev` write `s.issue` and `s.pr` directly, while other nodes return patches: two write paths to one state | **Accepted, documented.** A side effect must be on state before the next awaited call, or a crash duplicates the issue or PR (the test `a crash mid-run is resumable` fails without it). The engine is still the only persister. |
| 8 | Hand-synced list | `QA_STEPS` (adapters.ts) duplicates the CI job list (#29) | **Deferred to #29:** a root `pnpm verify` script becomes the single list, used by both → T1 |
| 1–4, 6, 7 | — | No issues found | — |

**Security.**
- Requests are untrusted text that reaches LLM prompts (prompt injection). Mitigations:
  - Read-only agents for intake, review and red-team.
  - Tool allow-list for the editing agents.
  - No shell. Prompts are passed via stdin.
  - Protected-branch refusal and the secret-file commit guard.
  - Prod only after a human merge.
- The phone entry point must allow-list chat ids → T2 (#25).

**Realistic production failure per path**
- GitHub 502 during `deploy_dev` → the run goes `failed` and resumes without duplicating the PR (tested).
- An agent CLI hangs → a 30-minute timeout per call, then `failed`, resumable.
- Two concurrent runs → `git fetch` and `worktree add` contend for the repo lock → T3.

## 2. Code quality
- `cli.ts` `main` exceeded the complexity ceiling (18 > 15) and was refactored into a command table during this review. Lint is clean.
- `parseJson` lost zod defaults in its typing (`kind?` became optional) and was fixed (`z.output<S>`).
- Error handling:
  - Malformed intake JSON → `clarify`, never `approve`.
  - Malformed red-team JSON → a blocking failure (fail closed).

## 3. Test review
| Path | Covered by |
| --- | --- |
| happy path to `await_approval`, labels, PR body, dispatch, notify | `graph: happy path` |
| prod gate requires a merged PR, deploys `main` only | `prod promotion…` |
| reject / clarify / phone labels / TDD prompt / read-only roles | `graph: intake gate` (4) |
| QA fail → retry with failures, 3-loop escalation, red-team blocking, $ and token budgets | `graph: Dev ↔ QA loop and budgets` (5) |
| crash + resume without duplicates, atomic FileStore, traversal-safe ids | `durability` (2) |
| $/feature charges all spend to shipped features | `FinOps` |
| real git worktree isolation, protected branches, secret guard | `git.test.ts` (2), **added by this review** |
| `GhCli`, `PnpmChecks`, `ClaudeCodeRunner` against real binaries | **gap** → T4 (needs `claude` + `gh` on a Linux runner) |

## 4. Performance
- A full QA pass (install, lint, typecheck, unit, int, contract, drift, E2E) takes about 3 to 5 minutes locally. At 3 loops a run costs at most about 15 minutes of QA, which is acceptable.
- Token spend dominates cost. It is bounded by the budget, so there is nothing to optimize before real traces exist.

## Failure modes
| Path | Failure | Handling | User sees |
| --- | --- | --- | --- |
| intake | model returns prose | → `clarify` | "please rephrase" |
| pm/dev | agent CLI error or timeout | run `failed`, error event, phone notified | ❌ message with node and error |
| qa | flaky E2E | counts as a failure, loops (max 3) → escalate | 🧑‍🚒 message + issue comment |
| deploy_dev | push or PR ok, dispatch fails | `failed`; resume reuses the PR | ❌ then ✅ after resume |
| deploy_prod | PR not merged | stays `awaiting_approval` | ⏸ "merge first" |
No critical gap: every path has handling and a visible message.

## NOT in scope
- **Postgres-backed run store:** file store + PVC is enough for one runner.
- **Parallel runs:** serialized instead (T3).
- **Cost dashboards in Grafana:** `orch report` markdown covers $/feature for now.

## Worktree parallelization strategy
Sequential implementation, no parallelization opportunity (one module).

## Implementation Tasks
- [ ] **T1 (P2)**: CI — add a root `pnpm verify` and make both CI (#29) and `QA_STEPS` use it. Surfaced by: red flag 8. Verify: CI and `orch` run identical gates.
- [ ] **T2 (P1)**: phone bot — allow-list Telegram chat ids before any run starts. Surfaced by: Architecture/security. → #25.
- [ ] **T3 (P2)**: phone bot — process requests one at a time (single-flight queue). Surfaced by: concurrent-run failure. → #25.
- [ ] **T4 (P2)**: first live run on a Linux/WSL box with `claude` + `gh`. Export `events.jsonl` to `docs/agents/runs/` and regenerate `finops.md`. Surfaced by: surface-check and deferred-asks rows. Owner: AI & Agent Systems Engineer.

## Unresolved decisions
None. T4 needs a person with a logged-in Claude Code CLI.

## Completion summary
- Step 0: scope accepted as-is.
- Reality rows: 7/7 emitted, 0 unverified premises, 2 findings.
- Architecture: 2 findings (1 accepted, 1 deferred → T1). Code quality: 2 issues, both fixed. Tests: 1 gap fixed (`git.test.ts`), 1 deferred (T4).
- Performance: no issues. Failure modes: 0 critical gaps.
