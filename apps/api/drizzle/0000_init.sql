-- Silteme v0.1 initial schema. Forward-only (expand → migrate → contract).
-- Mirrors docs/specs/DATA_MODEL.md. Invariants enforced in the DB, not only in app code.

CREATE TABLE creators (
  id uuid PRIMARY KEY,
  telegram_user_id bigint NOT NULL UNIQUE,
  telegram_chat_id bigint,
  telegram_username text,
  display_name text NOT NULL DEFAULT '',
  plan text NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'pro', 'business')),
  locale text NOT NULL DEFAULT 'kk' CHECK (locale IN ('kk', 'ru', 'en')),
  referred_by_page_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE pages (
  id uuid PRIMARY KEY,
  creator_id uuid NOT NULL UNIQUE REFERENCES creators(id),
  handle text NOT NULL CHECK (handle ~ '^[a-z0-9_.]{3,30}$'),
  title text NOT NULL DEFAULT '',
  bio text NOT NULL DEFAULT '',
  avatar_url text,
  default_locale text NOT NULL DEFAULT 'kk',
  theme jsonb NOT NULL DEFAULT '{"preset":"steppe"}',
  contacts jsonb NOT NULL DEFAULT '{}',
  kaspi jsonb NOT NULL DEFAULT '{"enabled":false}',
  lead_magnet jsonb,
  published boolean NOT NULL DEFAULT false,
  version integer NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX pages_handle_uq ON pages (lower(handle));
ALTER TABLE creators ADD CONSTRAINT creators_referred_by_fk FOREIGN KEY (referred_by_page_id) REFERENCES pages(id);

CREATE TABLE links (
  id uuid PRIMARY KEY,
  page_id uuid NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  title text NOT NULL,
  url text NOT NULL,
  icon text,
  enabled boolean NOT NULL DEFAULT true,
  position integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX links_page_position_idx ON links (page_id, position);

CREATE TABLE products (
  id uuid PRIMARY KEY,
  page_id uuid NOT NULL REFERENCES pages(id),
  type text NOT NULL CHECK (type IN ('physical', 'digital', 'consultation')),
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  price_minor bigint NOT NULL CHECK (price_minor >= 0),
  currency char(3) NOT NULL DEFAULT 'KZT',
  image_url text,
  payment_methods text[] NOT NULL DEFAULT '{kaspi}',
  digital_file_key text,
  duration_minutes integer,
  stock integer CHECK (stock IS NULL OR stock >= 0),
  active boolean NOT NULL DEFAULT true,
  archived_at timestamptz,
  position integer NOT NULL DEFAULT 0
);
CREATE INDEX products_page_active_idx ON products (page_id, active, position);

CREATE TABLE availability_rules (
  product_id uuid PRIMARY KEY REFERENCES products(id),
  timezone text NOT NULL DEFAULT 'Asia/Almaty',
  weekly jsonb NOT NULL DEFAULT '[]'
);

CREATE TABLE orders (
  id uuid PRIMARY KEY,
  page_id uuid NOT NULL REFERENCES pages(id),
  product_id uuid NOT NULL REFERENCES products(id),
  quantity integer NOT NULL DEFAULT 1 CHECK (quantity BETWEEN 1 AND 50),
  total_minor bigint NOT NULL,
  currency char(3) NOT NULL,
  payment_method text NOT NULL CHECK (payment_method IN ('stripe', 'kaspi')),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'awaiting_confirmation', 'paid', 'fulfilled', 'cancelled', 'expired', 'failed')),
  reference text NOT NULL UNIQUE,
  buyer_name text NOT NULL,
  buyer_phone_enc text NOT NULL,
  buyer_email_enc text,
  buyer_phone_last4 text NOT NULL,
  buyer_extra_enc text,
  access_token_hash text NOT NULL,
  stripe_session_id text UNIQUE,
  idempotency_key text NOT NULL,
  utm_source text,
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz,
  fulfilled_at timestamptz,
  expires_at timestamptz NOT NULL
);
CREATE UNIQUE INDEX orders_idem_uq ON orders (page_id, idempotency_key);
CREATE INDEX orders_page_status_idx ON orders (page_id, status, created_at DESC);
CREATE INDEX orders_expiry_idx ON orders (expires_at) WHERE status IN ('pending', 'awaiting_confirmation');

CREATE TABLE bookings (
  id uuid PRIMARY KEY,
  order_id uuid NOT NULL UNIQUE REFERENCES orders(id),
  product_id uuid NOT NULL REFERENCES products(id),
  slot_start timestamptz NOT NULL,
  slot_end timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'held' CHECK (status IN ('held', 'confirmed', 'cancelled'))
);
-- Domain invariant #3: a slot can never be sold twice.
CREATE UNIQUE INDEX bookings_slot_uq ON bookings (product_id, slot_start) WHERE status <> 'cancelled';

CREATE TABLE payment_events (
  id uuid PRIMARY KEY,
  provider text NOT NULL,
  provider_event_id text NOT NULL,
  order_id uuid REFERENCES orders(id),
  type text NOT NULL,
  payload jsonb NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now()
);
-- Domain invariant #2: one provider event = at most one transition.
CREATE UNIQUE INDEX payment_events_uq ON payment_events (provider, provider_event_id);

CREATE TABLE leads (
  id uuid PRIMARY KEY,
  page_id uuid NOT NULL REFERENCES pages(id),
  email_enc text,
  phone_enc text,
  contact_hash text NOT NULL,
  name text,
  consent_at timestamptz NOT NULL,
  utm_source text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX leads_dedupe_uq ON leads (page_id, contact_hash);

CREATE TABLE click_events (
  page_id uuid NOT NULL,
  kind text NOT NULL,
  target_id uuid,
  session_id text NOT NULL,
  utm_source text,
  occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX click_events_page_time_idx ON click_events (page_id, occurred_at);

CREATE TABLE click_daily (
  page_id uuid NOT NULL,
  day date NOT NULL,
  kind text NOT NULL,
  target_id uuid,
  utm_source text NOT NULL DEFAULT 'direct',
  count integer NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX click_daily_uq ON click_daily (page_id, day, kind, coalesce(target_id, '00000000-0000-0000-0000-000000000000'::uuid), utm_source);

CREATE TABLE referrals (
  id uuid PRIMARY KEY,
  referrer_page_id uuid NOT NULL REFERENCES pages(id),
  referred_creator_id uuid NOT NULL UNIQUE REFERENCES creators(id),
  rewarded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE idempotency_keys (
  key text NOT NULL,
  scope text NOT NULL,
  request_hash text NOT NULL,
  status_code integer NOT NULL,
  response jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (scope, key)
);
