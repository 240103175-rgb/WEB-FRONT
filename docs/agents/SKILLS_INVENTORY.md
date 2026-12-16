# Skills inventory (≥ 10 GitHub skills + 2–3 custom)

## Open-source skills from GitHub
| # | Skill | Source URL | Purpose in Silteme | Evidence of use (PR / log / artifact) |
|---|---|---|---|---|
| 1 | gstack office-hours | https://github.com/garrytan/gstack | wedge / ICP pressure test | docs/product/office-hours.md |
| 2 | gstack plan-ceo-review | https://github.com/garrytan/gstack | scope cut | docs/product/ceo-review.md |
| 3 | gstack plan-design-review | https://github.com/garrytan/gstack | UX friction | docs/product/design-review.md |
| 4 | gstack plan-eng-review | https://github.com/garrytan/gstack | data flows, failure modes | docs/product/eng-review.md |
| 5 | k6 agent skill (xk6-subcommand-agent) | https://github.com/grafana/xk6-subcommand-agent | Playwright flow → k6/browser | load-testing/ |
| 6 | Playwright / browser QA skill | *TBD* | E2E | |
| 7 | OWASP / security review skill | *TBD* | red-team QA node | |
| 8 | Terraform skill | *TBD* | IaC | |
| 9 | Kubernetes / Helm skill | *TBD* | charts | |
| 10 | OpenTelemetry skill | *TBD* | instrumentation | |
| 11 | Next.js skill | *TBD* | web | |

## Custom skills (`.agents/skills/`)
| Skill | Trigger | Status |
|---|---|---|
| `contract-drift-auditor` | any change to openapi.yaml, apps/api routes or apps/web API calls | planned |
| `payment-invariants-reviewer` | any change touching orders, payments, bookings, webhooks | planned |
| `load-test-bottleneck-analyzer` | after a load tier run; reads k6 summary + Grafana export | planned |
