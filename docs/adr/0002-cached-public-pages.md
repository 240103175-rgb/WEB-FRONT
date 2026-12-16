# ADR-0002: Public pages served from CDN + ISR + Redis

* Status: Accepted · 2026-12-15

## Context
The product's core complexity (Track B #19) and the 100K-user load tier both hit the public page. Postgres must not be on this path.

## Decision
Three cache layers: Cloudflare edge (`s-maxage=60, stale-while-revalidate=600`), Next.js ISR with `revalidateTag`, Redis `page:{handle}:v{version}`. Writes bump `pages.version`, delete Redis key, revalidate tag, purge CF URL. View/click events are written to a Redis Stream and flushed in batches.

## Consequences
+ Origin load at 100K users is dominated by beacon POSTs (cheap, async).
+ Easy to prove in load report (cache hit ratio panel).
− Up to ~5 s staleness after edits (acceptable; AC-1.3).
