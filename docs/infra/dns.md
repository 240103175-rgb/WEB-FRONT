# DNS and domain (deploy-day checklist)

> **Status:** the domain is **`silteme.org.kz`**, delegated to Cloudflare; prod and dev run on EKS. `silteme.kz` belongs to an unrelated site, so we never use it.
> Everywhere below, `<D>` is the apex domain you buy, e.g. `example.kz`.

## 1. One variable
Set it once in GitHub → Settings → Secrets and variables → Actions → **Variables**:

| Variable | Value | Used by |
| --- | --- | --- |
| `APP_DOMAIN` | `<D>` | `deploy-dev` / `deploy-prod` (Helm `domain`/`apiHost`, smoke tests, `NEXT_PUBLIC_APP_URL`/`API_URL` build args), `terraform` (`TF_VAR_domain`) |
| `ACME_EMAIL` | a team mailbox on `<D>` or Gmail | Let's Encrypt account, DMARC reports |
| `CLOUDFLARE_ZONE_ID` | from the Cloudflare zone overview | Terraform DNS records |

> ⚠️ Wiring these variables into the deploy workflows, Helm hosts and Terraform is in branch `chore/64-domain-variable` (#64). It is not merged yet: pushing workflow files needs a token with the `workflow` scope. Until then the workflows still contain the old hard-coded host.

## 2. Records (created by `infra/terraform/dns.tf` when `CLOUDFLARE_ZONE_ID` is set)
| Name | Type | Target | Proxy |
| --- | --- | --- | --- |
| `<D>` | CNAME (flattened) | ingress NLB hostname (`kubectl -n ingress-nginx get svc`) | orange (CDN/WAF) |
| `api.<D>` | CNAME | same NLB | orange |
| `dev.<D>`, `api.dev.<D>` | CNAME | same NLB | orange — ⚠️ Universal SSL does not cover `api.dev.<D>` (two levels): use a one-level host or an Advanced Certificate (#84) |
| `obs.<D>` | CNAME | same NLB | grey (Grafana behind auth) |
| `send.<D>` | MX/TXT | Resend's values (SPF, DKIM) | — |
| `_dmarc.<D>` | TXT | `v=DMARC1; p=quarantine; rua=mailto:<ACME_EMAIL>` | — |

Registrar: set the nameservers to the two Cloudflare ones for the zone. A `.kz` delegation can take a few hours.

## 3. TLS
- cert-manager issues Let's Encrypt certificates per Ingress host (HTTP-01). Cloudflare SSL mode: **Full (strict)**.
- HSTS is set by the Ingress. Target: **A or A+** on SSL Labs. Save the screenshot as `docs/infra/tls-proof.png`.

## 4. Still hard-coded, change on deploy day
- `infra/otel/collector-config.yaml`: CORS `allowed_origins` for browser traces.
- `EMAIL_FROM` in the API's secret (`Silteme <no-reply@<D>>`).

## 5. Verify
First run, 2026-12-17: **prod 12/12** ([evidence](evidence/deploy-day-2026-12-17-prod/checks.md)); **dev 8/12**, the API host fails TLS ([evidence](evidence/deploy-day-2026-12-17-dev/checks.md), #84).

Run the deploy-day check: [`infra/drills/deploy-day-check.sh`](../../infra/drills/deploy-day-check.sh) `<D>`.
