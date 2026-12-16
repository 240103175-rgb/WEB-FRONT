# ADR-0001: TypeScript monorepo, OpenAPI-first contract

* Status: Accepted · 2026-12-15

## Context
4 people, < 3 days, one codebase that agents edit constantly. We need one language end to end and a contract that CI can enforce.

## Decision
pnpm + Turborepo monorepo (`apps/web`, `apps/api`, `apps/worker`, `packages/api-client`). `docs/specs/openapi.yaml` is hand-edited first; `openapi-typescript` generates client types; the API validates requests/responses against the same file. CI step `pnpm gen:api && git diff --exit-code` fails on drift; Schemathesis runs against the API in CI.

## Consequences
+ One toolchain for agents (lint/typecheck/test identical everywhere).
+ Contract drift is a red CI build, not a production bug.
− Spec must be updated before code — slower for tiny changes (acceptable).
