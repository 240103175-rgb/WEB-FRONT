# TLS proof — SSL Labs, 2026-12-17

After setting Cloudflare **Minimum TLS Version = 1.2** and SSL mode **Full (strict)** (origin certs are Let's Encrypt via cert-manager):

| Host | Endpoints (IPv4 + IPv6) | Grade | Protocols | HSTS |
| --- | --- | --- | --- | --- |
| `silteme.org.kz` | 4 | **A+ ×4** | TLS 1.2, TLS 1.3 | max-age 31536000, includeSubDomains, preload |
| `api.silteme.org.kz` | 4 | **A+ ×4** | TLS 1.2, TLS 1.3 | max-age 31536000, includeSubDomains, preload |

Before the change, the same hosts scored **B** (TLS 1.0/1.1 still enabled at the Cloudflare edge). Raw results: the two JSON files here (trimmed SSL Labs API v3 output).

`dev.silteme.org.kz` is proxied the same way. `api.dev.silteme.org.kz` is DNS-only (two-level host, not covered by Universal SSL) and is served directly with its Let's Encrypt cert (valid to 2027-03-17).
