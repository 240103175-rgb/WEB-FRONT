# gstack /document-release: docs sync for the 17 Dec release

**Skill:** gstack `document-release` ([vendored](../../../.agents/skills/vendor/gstack-document-release/SKILL.md)),
standalone mode, run by the Claude Code agent on 2026-12-17 (issues #22 and #48).
- **Diff base:** `main` before #49–#56.
- **Changes covered:** CI/CD, Docker/Helm, Terraform, phone bot, presentation, AI evals.

## Audit
| Doc | Stale fact (from the diff) | Action |
| --- | --- | --- |
| README.md | Quickstart ran `docker compose up -d postgres redis`, but the repo has no compose file. The API defaults to embedded PGlite | Fixed: PGlite quickstart with `pnpm db:seed`, and Postgres/Redis shown as an option |
| README.md | Diagram and map said PgBouncer and "Helm/Kustomize". Terraform provisions RDS Proxy, and only Helm exists | Fixed |
| README.md | No list of the CI gates and no `pnpm eval:ai` | Added a "Quality gates" table |
| README.md | URLs read as if live | Added a dated status line: the domain and AWS are not bought yet, so nothing is live |
| README.md | Team table all TBD | Added the GitHub members. **Role assignment left to the team** (subjective, the skill says to ask) |
| ARCHITECTURE.md | "PostgreSQL 16 + PgBouncer" | Fixed to RDS Proxy, with a Terraform reference |
| AGENTS.md | Command list lacked `pnpm eval:ai` | Added |
| CHANGELOG.md | No entries for user-visible changes | Two entries added with **Edit** (none rewritten), each naming its true source: eval or review, not user feedback |
| docs/ROADMAP.md | §0 still asked humans to merge #37–#47. #25, #27–#29 showed ⬜ | Updated statuses (#48) |

## Not changed (would need a human)
- VERSION: none exists, so no bump.
- Live URLs: they stay "planned" until #26 is done.
