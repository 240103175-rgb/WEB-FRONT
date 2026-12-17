// Drizzle table definitions mirroring drizzle/0000_init.sql (the SQL file is the migration source of truth).
import {
  bigint,
  boolean,
  char,
  date,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

export type Theme = { preset?: 'steppe' | 'almaty_night' | 'minimal' | 'bazaar'; accent_color?: string };
export type Contacts = {
  whatsapp_phone?: string | null;
  telegram_username?: string | null;
  instagram_username?: string | null;
};
export type Kaspi = {
  enabled?: boolean;
  pay_link?: string | null;
  qr_image_url?: string | null;
  recipient_name?: string | null;
  gold_phone?: string | null;
};
export type LeadMagnet = { title: string; collect: 'email' | 'phone' | 'both'; file_url?: string };
export type WeeklyRule = { weekday: number; start: string; end: string };

export const creators = pgTable('creators', {
  id: uuid('id').primaryKey(),
  telegramUserId: bigint('telegram_user_id', { mode: 'number' }).notNull(),
  telegramChatId: bigint('telegram_chat_id', { mode: 'number' }),
  telegramUsername: text('telegram_username'),
  displayName: text('display_name').notNull().default(''),
  plan: text('plan').$type<'free' | 'pro' | 'business'>().notNull().default('free'),
  locale: text('locale').$type<'kk' | 'ru' | 'en'>().notNull().default('kk'),
  referredByPageId: uuid('referred_by_page_id'),
  createdAt: ts('created_at').notNull().defaultNow(),
});

export const pages = pgTable('pages', {
  id: uuid('id').primaryKey(),
  creatorId: uuid('creator_id').notNull(),
  handle: text('handle').notNull(),
  title: text('title').notNull().default(''),
  bio: text('bio').notNull().default(''),
  avatarUrl: text('avatar_url'),
  defaultLocale: text('default_locale').$type<'kk' | 'ru' | 'en'>().notNull().default('kk'),
  theme: jsonb('theme').$type<Theme>().notNull(),
  contacts: jsonb('contacts').$type<Contacts>().notNull(),
  kaspi: jsonb('kaspi').$type<Kaspi>().notNull(),
  leadMagnet: jsonb('lead_magnet').$type<LeadMagnet | null>(),
  published: boolean('published').notNull().default(false),
  version: integer('version').notNull().default(1),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

export const links = pgTable('links', {
  id: uuid('id').primaryKey(),
  pageId: uuid('page_id').notNull(),
  title: text('title').notNull(),
  url: text('url').notNull(),
  icon: text('icon'),
  enabled: boolean('enabled').notNull().default(true),
  position: integer('position').notNull(),
  createdAt: ts('created_at').notNull().defaultNow(),
});

export const products = pgTable('products', {
  id: uuid('id').primaryKey(),
  pageId: uuid('page_id').notNull(),
  type: text('type').$type<'physical' | 'digital' | 'consultation'>().notNull(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  priceMinor: bigint('price_minor', { mode: 'number' }).notNull(),
  currency: char('currency', { length: 3 }).$type<'KZT' | 'USD' | 'RUB'>().notNull().default('KZT'),
  imageUrl: text('image_url'),
  paymentMethods: text('payment_methods').array().$type<('stripe' | 'kaspi')[]>().notNull(),
  digitalFileKey: text('digital_file_key'),
  durationMinutes: integer('duration_minutes'),
  stock: integer('stock'),
  active: boolean('active').notNull().default(true),
  archivedAt: ts('archived_at'),
  position: integer('position').notNull().default(0),
});

export const availabilityRules = pgTable('availability_rules', {
  productId: uuid('product_id').primaryKey(),
  timezone: text('timezone').notNull().default('Asia/Almaty'),
  weekly: jsonb('weekly').$type<WeeklyRule[]>().notNull(),
});

export type OrderStatusDb =
  'pending' | 'awaiting_confirmation' | 'paid' | 'fulfilled' | 'cancelled' | 'expired' | 'failed';

export const orders = pgTable('orders', {
  id: uuid('id').primaryKey(),
  pageId: uuid('page_id').notNull(),
  productId: uuid('product_id').notNull(),
  quantity: integer('quantity').notNull(),
  totalMinor: bigint('total_minor', { mode: 'number' }).notNull(),
  currency: char('currency', { length: 3 }).$type<'KZT' | 'USD' | 'RUB'>().notNull(),
  paymentMethod: text('payment_method').$type<'stripe' | 'kaspi'>().notNull(),
  status: text('status').$type<OrderStatusDb>().notNull(),
  reference: text('reference').notNull(),
  buyerName: text('buyer_name').notNull(),
  buyerPhoneEnc: text('buyer_phone_enc').notNull(),
  buyerEmailEnc: text('buyer_email_enc'),
  buyerPhoneLast4: text('buyer_phone_last4').notNull(),
  buyerExtraEnc: text('buyer_extra_enc'),
  accessTokenHash: text('access_token_hash').notNull(),
  stripeSessionId: text('stripe_session_id'),
  idempotencyKey: text('idempotency_key').notNull(),
  utmSource: text('utm_source'),
  createdAt: ts('created_at').notNull().defaultNow(),
  paidAt: ts('paid_at'),
  fulfilledAt: ts('fulfilled_at'),
  expiresAt: ts('expires_at').notNull(),
});

export const bookings = pgTable('bookings', {
  id: uuid('id').primaryKey(),
  orderId: uuid('order_id').notNull(),
  productId: uuid('product_id').notNull(),
  slotStart: ts('slot_start').notNull(),
  slotEnd: ts('slot_end').notNull(),
  status: text('status').$type<'held' | 'confirmed' | 'cancelled'>().notNull().default('held'),
});

export const paymentEvents = pgTable('payment_events', {
  id: uuid('id').primaryKey(),
  provider: text('provider').notNull(),
  providerEventId: text('provider_event_id').notNull(),
  orderId: uuid('order_id'),
  type: text('type').notNull(),
  payload: jsonb('payload').notNull(),
  receivedAt: ts('received_at').notNull().defaultNow(),
});

export const leads = pgTable('leads', {
  id: uuid('id').primaryKey(),
  pageId: uuid('page_id').notNull(),
  emailEnc: text('email_enc'),
  phoneEnc: text('phone_enc'),
  contactHash: text('contact_hash').notNull(),
  name: text('name'),
  consentAt: ts('consent_at').notNull(),
  utmSource: text('utm_source'),
  createdAt: ts('created_at').notNull().defaultNow(),
});

export const clickEvents = pgTable('click_events', {
  pageId: uuid('page_id').notNull(),
  kind: text('kind').notNull(),
  targetId: uuid('target_id'),
  sessionId: text('session_id').notNull(),
  utmSource: text('utm_source'),
  occurredAt: ts('occurred_at').notNull().defaultNow(),
});

export const clickDaily = pgTable('click_daily', {
  pageId: uuid('page_id').notNull(),
  day: date('day', { mode: 'string' }).notNull(),
  kind: text('kind').notNull(),
  targetId: uuid('target_id'),
  utmSource: text('utm_source').notNull(),
  count: integer('count').notNull(),
});

export const referrals = pgTable('referrals', {
  id: uuid('id').primaryKey(),
  referrerPageId: uuid('referrer_page_id').notNull(),
  referredCreatorId: uuid('referred_creator_id').notNull(),
  rewardedAt: ts('rewarded_at'),
  createdAt: ts('created_at').notNull().defaultNow(),
});

export const idempotencyKeys = pgTable('idempotency_keys', {
  key: text('key').notNull(),
  scope: text('scope').notNull(),
  requestHash: text('request_hash').notNull(),
  statusCode: integer('status_code').notNull(),
  response: jsonb('response').notNull(),
  createdAt: ts('created_at').notNull().defaultNow(),
});
