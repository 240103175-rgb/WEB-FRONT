# AI evals

`ai-draft/` is the golden-set eval for the AI page builder (`POST /v1/me/ai/page-draft`, AC-7.1).

| File | What |
| --- | --- |
| `ai-draft/golden.jsonl` | 30 real-shaped seller texts (kk / ru / mixed, with and without prices, emoji spam, one prompt-injection case) |
| `ai-draft/checks.ts` | Deterministic checks: format, price grounding (no invented prices), injection resistance, no unsupported claims (delivery / guarantee / free / discount), Kazakh is really Kazakh, ≤ 2 emoji |
| `ai-draft/run.ts` | Runner and gate: case pass rate ≥ 90 %, zero invented prices, live p95 ≤ 15 s |

```bash
pnpm eval:ai                       # mock gateway: every PR in CI (verify job)
GEMINI_API_KEY=… pnpm eval:ai --mode live --out report.md   # real model, before a prompt/model change
```

CI: the `verify` job runs the mock eval on every PR. The `ai-evals-live` job runs the live eval on PRs labelled
`ai-agent` (or by hand) when the `GEMINI_API_KEY` secret is set; it writes the report to the job summary.
