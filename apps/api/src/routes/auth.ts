import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { creators, pages, referrals } from '../db/schema.js';
import { validateHandle } from '../domain/handle.js';
import { verifyTelegramLogin } from '../integrations/telegram.js';
import { issueToken, parse, requireCreator } from '../lib/http.js';
import { uuidv7 } from '../lib/ids.js';
import { notFound, unauthorized } from '../lib/problem.js';

const TelegramAuth = z.object({
  id: z.number().int(),
  first_name: z.string().optional(),
  last_name: z.string().optional(),
  username: z.string().optional(),
  photo_url: z.string().url().optional(),
  auth_date: z.number().int(),
  hash: z.string(),
  ref: z.string().optional(),
});

export function creatorDto(c: typeof creators.$inferSelect) {
  return {
    id: c.id,
    display_name: c.displayName,
    telegram_username: c.telegramUsername,
    plan: c.plan,
    locale: c.locale,
    created_at: c.createdAt.toISOString(),
  };
}

async function pickHandle(ctx: AppContext, preferred: string | undefined, tgId: number): Promise<string> {
  const base = (preferred ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9_.]/g, '')
    .slice(0, 24);
  const candidates = [base, `${base}_kz`, `seller${tgId}`].filter((h) => !validateHandle(h));
  for (const h of candidates) {
    const [taken] = await ctx.db.select({ id: pages.id }).from(pages).where(eq(pages.handle, h)).limit(1);
    if (!taken) return h;
  }
  return `seller${tgId}`;
}

async function signupCreator(ctx: AppContext, body: z.infer<typeof TelegramAuth>) {
  const creatorId = uuidv7();
  const pageId = uuidv7();
  const handle = await pickHandle(ctx, body.username, body.id);
  const [referrer] = body.ref
    ? await ctx.db
        .select({ id: pages.id })
        .from(pages)
        .where(eq(pages.handle, body.ref.toLowerCase()))
        .limit(1)
    : [];
  const displayName = [body.first_name, body.last_name].filter(Boolean).join(' ');
  await ctx.db.transaction(async (tx) => {
    await tx.insert(creators).values({
      id: creatorId,
      telegramUserId: body.id,
      telegramUsername: body.username ?? null,
      displayName,
      referredByPageId: referrer?.id ?? null,
    });
    await tx.insert(pages).values({
      id: pageId,
      creatorId,
      handle,
      title: displayName || handle,
      avatarUrl: body.photo_url ?? null,
      theme: { preset: 'steppe' },
      contacts: { telegram_username: body.username ?? null },
      kaspi: { enabled: false },
    });
    // Growth loop: referral attribution ("Made with Silteme" badge carries ?ref=<handle>).
    if (referrer)
      await tx
        .insert(referrals)
        .values({ id: uuidv7(), referrerPageId: referrer.id, referredCreatorId: creatorId });
  });
  const [created] = await ctx.db.select().from(creators).where(eq(creators.id, creatorId));
  return created!;
}

export async function authRoutes(app: FastifyInstance, ctx: AppContext) {
  app.post('/auth/telegram', async (req) => {
    const body = parse(TelegramAuth, req.body);
    const signed = Object.fromEntries(Object.entries(body).filter(([k]) => k !== 'ref'));
    if (!verifyTelegramLogin(signed, ctx.cfg.TELEGRAM_BOT_TOKEN))
      throw unauthorized('Bad Telegram signature');
    const [existing] = await ctx.db
      .select()
      .from(creators)
      .where(eq(creators.telegramUserId, body.id))
      .limit(1);
    const creator = existing ?? (await signupCreator(ctx, body));
    const { token, ttlSec } = await issueToken(ctx, creator.id);
    return { access_token: token, expires_in: ttlSec, creator: creatorDto(creator) };
  });

  app.get('/me', async (req) => {
    const id = await requireCreator(ctx, req);
    const [c] = await ctx.db.select().from(creators).where(eq(creators.id, id));
    if (!c) throw notFound('Creator');
    return creatorDto(c);
  });
}
