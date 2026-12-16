# ADR-0004: Kubernetes + OpenTelemetry → Grafana LGTM

* Status: Proposed · 2026-12-15 (Platform lead to confirm cloud: AWS EKS vs DigitalOcean DOKS vs Hetzner k3s based on budget)

## Decision
Terraform-provisioned managed Kubernetes, Helm charts per app, cert-manager + Let's Encrypt, NGINX Ingress, Cloudflare in front (WAF, DNS for `silteme.kz`). OTel Node SDK in web/api/worker → OTel Collector (DaemonSet + gateway) → Grafana LGTM (Loki, Tempo, Prometheus/Mimir, Grafana) at `obs.silteme.kz`. Alertmanager → Telegram team chat + AI On-Call Responder (read-only Grafana/Tempo/GitHub token).

## Consequences
+ Matches course rubric (equivalent to ADOT path), cheap to run self-hosted.
− Self-hosted LGTM costs ops time; fallback is Grafana Cloud free tier.
