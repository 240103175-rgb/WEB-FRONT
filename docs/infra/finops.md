# FinOps: monthly cloud cost (idle vs peak) and agent $/feature

**Status (2026-12-17):** the AWS account has not been opened yet, so these are **estimates** from the Terraform sizing
(`infra/terraform`) and AWS list prices for eu-central-1. They must be replaced with Cost Explorer exports after the
first month and the load-test tiers (#33).

## Idle baseline vs. load-test peak
| Item | Idle baseline / mo | Peak (7-tier load test, est.) | Notes |
| --- | --- | --- | --- |
| EKS control plane | $73 | $73 | fixed |
| Nodes (`t3.large`, **spot**) | 2 × ≈ $22 = $45 | up to `node_max` 10 for ≈ 4 h × $0.035/h ≈ **+$1.4 per full run** | spot is ~65–70 % below on-demand. The PDBs keep ≥ 1–2 replicas during a spot reclaim |
| NAT gateway + NLB | $50 | + data processing: ≈ $0.05/GB on origin traffic | the CDN absorbs public-page reads, so origin GB stay low |
| RDS `db.t4g.medium` + RDS Proxy | $75 | same, or a temporary scale-up to `db.r6g.large` (≈ +$0.25/h) if the 50K+ tiers saturate | the proxy keeps the connection count flat as pods scale |
| ElastiCache `cache.t4g.small` | $25 | same | |
| ECR, S3, Secrets Manager, CloudWatch | $10 | + log volume during the run | |
| **Total** | **≈ $280 / mo** | **≈ $280 + $5–15 per full 1K→100K run** | the k6 load generators run outside AWS (CI runner or a laptop) |

## Guardrails already in code
- **Budget alarm:** `infra/terraform/budget.tf` emails at 50/80/100 % of actual spend, and at 100 % of forecast.
  `monthly_budget_usd` defaults to 300.
- **Spot nodes and autoscaling:** `capacity_type` and `node_min`/`node_max` in `infra/terraform/eks.tf`. The HPA bounds
  are in `infra/k8s/silteme/values*.yaml` (prod api/web 3–30, worker 2–8).
- **Cache-first reads:** ADR-0002. Visitor traffic does not scale the DB.

## Optimisation plan (ordered by $ saved)
1. **Pre-PMF:** k3s on one VM instead of EKS + NAT. ≈ $40/mo, about −85 %. It is an approved equivalent in the
   requirements. Keep the EKS Terraform for the defense demo, and `terraform destroy` between demos.
2. **Scale nodes to 0 at night on `dev`.** About −30 % of node cost.
3. **One NAT gateway** (already the case), plus VPC endpoints for ECR/S3 so image pulls skip NAT data charges.
4. **RDS:** stay on Graviton `t4g`. Reserve it only after 3 stable months.

## Agent FinOps (`$/feature`)
The orchestrator records token and $ usage per run, and `orch report --out docs/agents/finops.md` writes the
`$/feature` table (`orchestrator/src/finops.ts`). **No live orchestrator run has happened yet**: it needs the `claude`
and `gh` CLIs on a signed-in machine. The table is therefore empty, and nothing is back-filled.
