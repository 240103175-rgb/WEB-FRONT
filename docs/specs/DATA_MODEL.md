# Data model — v0.1

PostgreSQL 16. IDs `uuid` (v7, time-ordered). Money `bigint` minor units + `char(3)` currency. All timestamps `timestamptz`.

```mermaid
erDiagram
  creators ||--|| pages : owns
  pages ||--o{ links : has
  pages ||--o{ products : sells
  products ||--o| availability_rules : "consultation"
  products ||--o{ orders : "ordered as"
  orders ||--o| bookings : reserves
  orders ||--o{ payment_events : "receives"
  pages ||--o{ leads : captures
  pages ||--o{ click_daily : aggregates
  creators ||--o{ referrals : invites
```

## Tables

### creators
| column | type | notes |
| --- | --- | --- |
| id | uuid pk | |
| telegram_user_id | bigint unique not null | login + notification chat |
| telegram_chat_id | bigint null | set after `/start` in bot |
| display_name | text | |
| plan | text check in (free, pro, business) | default free |
| locale | text | kk / ru / en |
| referred_by_page_id | uuid null fk pages | growth loop |
| created_at | timestamptz | |

### pages
| column | type | notes |
| --- | --- | --- |
| id | uuid pk | |
| creator_id | uuid unique fk | 1 page per creator in V1 |
| handle | citext unique | `^[a-z0-9_.]{3,30}$`, reserved words blocked |
| title, bio, avatar_url | text | |
| default_locale | text | |
| theme | jsonb | preset + accent |
| contacts | jsonb | whatsapp / telegram / instagram |
| kaspi | jsonb | enabled, pay_link, qr_image_url, recipient_name |
| published | boolean | |
| version | int | bumped on every write → cache key / ETag |
| updated_at | timestamptz | |

### links
`id, page_id fk, title, url, icon, enabled, position int, created_at` — index `(page_id, position)`.

### products
`id, page_id fk, type (physical|digital|consultation), title, description, price_minor bigint, currency, image_url, payment_methods text[], digital_file_key, duration_minutes, stock int null, active, archived_at, position` — index `(page_id, active, position)`.

### availability_rules
`product_id pk fk, timezone text default 'Asia/Almaty', weekly jsonb` (list of weekday/start/end).

### orders
| column | type | notes |
| --- | --- | --- |
| id | uuid pk | |
| page_id, product_id | uuid fk | |
| quantity | int | |
| total_minor, currency | bigint, char(3) | snapshot at checkout |
| payment_method | text | stripe / kaspi |
| status | text | see state machine |
| reference | text unique | 6-char code (`SLT-4K9Q`) for Kaspi comment |
| buyer_name | text | |
| buyer_phone_enc, buyer_email_enc | bytea | encrypted (pgcrypto / app-level), never logged |
| buyer_phone_last4 | text | for masked display |
| access_token_hash | text | buyer status token |
| stripe_session_id | text unique null | |
| idempotency_key | text | unique `(page_id, idempotency_key)` |
| utm_source | text | attribution |
| created_at, paid_at, fulfilled_at, expires_at | timestamptz | |

Index: `(page_id, status, created_at desc)`, partial `(expires_at) where status in ('pending','awaiting_confirmation')` for the expiry job.

**State machine**
```mermaid
stateDiagram-v2
  [*] --> pending
  pending --> paid: stripe webhook checkout.session.completed
  pending --> awaiting_confirmation: buyer "I paid" (kaspi)
  awaiting_confirmation --> paid: seller confirm_payment
  pending --> expired: TTL 30 min (stripe) / 24 h (kaspi)
  awaiting_confirmation --> cancelled: seller cancel
  pending --> failed: stripe payment_failed
  paid --> fulfilled: seller fulfill / auto for digital
  paid --> cancelled: seller cancel (refund manual)
```

### bookings
`id, order_id unique fk, product_id fk, slot_start timestamptz, slot_end timestamptz, status (held|confirmed|cancelled)`
**Invariant:** `create unique index on bookings (product_id, slot_start) where status <> 'cancelled'` — no double booking, enforced by DB not app code.

### payment_events
`id, provider, provider_event_id, order_id, type, payload jsonb, received_at` — **unique `(provider, provider_event_id)`** gives webhook idempotency.

### leads
`id, page_id fk, email_enc, phone_enc, name, consent_at, utm_source, created_at` — unique `(page_id, email_hash)` to dedupe.

### click_events (raw, short retention) and click_daily (rollup)
* Events are buffered in Redis (`XADD clicks`) and flushed by the worker in batches of 1 000 to `click_events` (partitioned by day, 30-day retention).
* `click_daily(page_id, day, kind, target_id, utm_source, count)` — upserted rollup that the analytics endpoint reads. Keeps analytics queries O(days) not O(events).

### referrals
`id, referrer_page_id, referred_creator_id, rewarded_at`.

### idempotency_keys
`key, scope, request_hash, response jsonb, created_at` — 24 h TTL, used by checkout / leads / transitions.

## Cache keys (Redis)
| key | value | TTL | invalidated by |
| --- | --- | --- | --- |
| `page:{handle}:v{version}` | serialized PublicPage | 10 min | any page/link/product write bumps `pages.version` |
| `page:handle:{handle}` | current version number | 10 min | same |
| `slots:{product_id}:{date}` | free slots | 30 s | booking create/cancel |
| `rl:{ip}:{route}` | counter | 60 s | — |

## Migrations
Drizzle, forward-only, expand → migrate → contract. Run as a Kubernetes `Job` (Helm pre-upgrade hook) before new pods roll out.
