---
name: contract-drift-auditor
description: Use before opening or reviewing any PR that touches apps/api/src/routes, docs/specs/openapi.yaml or packages/api-client. Finds drift between the OpenAPI contract, the Fastify routes and the generated client, and blocks the PR until they agree.
---

# Contract drift auditor

`docs/specs/openapi.yaml` is source of truth #1 (AGENTS.md). Drift appears in three places, so check all three.

## When to run
- Diff touches `apps/api/src/routes/**`, `docs/specs/openapi.yaml` or `packages/api-client/**`.
- A contract test fails with "no schema for <op> <status>".
- Before a release tag.

## Steps
1. **Route ↔ spec diff**:
   `node .agents/skills/contract-drift-auditor/scripts/audit.mjs`
   - `missing_in_api`: a spec operation with no Fastify handler. Implement it, or remove it from the spec in the same PR.
   - `undocumented_in_api`: a handler that is not in the spec. Add it to the spec **first**, then regenerate.
   - The script exits 1 on any drift.
2. **Client drift**: run `pnpm check:drift`. A diff means someone edited the spec without `pnpm gen:api`. Commit the regenerated `packages/api-client/src/schema.ts`.
3. **Response drift**: run `pnpm --filter @silteme/api test:contract`. Every status a test hits must validate against the spec. If you added an operation, add one contract case that hits it.
4. **Breaking-change check** (spec diff against the base branch):
   - removed path, operation or response field → **breaking**; needs a new ADR plus a version note.
   - a new required request field → **breaking** for old clients.
   - a new optional field, response or operation → safe.

## Report format (paste into the PR)
```
Contract audit: <PASS|FAIL>
- routes vs spec: <n> ops, missing_in_api=[...], undocumented=[...]
- client drift: <clean|dirty>
- contract tests: <passed>/<total>
- breaking changes: <none|list + ADR link>
```

## Never
- Do not "fix" drift by deleting a contract test or loosening a schema to `{}`.
- Do not hand-edit `packages/api-client/src/schema.ts`.
