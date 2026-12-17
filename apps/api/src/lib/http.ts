import type { FastifyReply, FastifyRequest } from 'fastify';
import { jwtVerify, SignJWT } from 'jose';
import type { z } from 'zod';
import type { AppContext } from '../context.js';
import { ProblemError, unauthorized } from './problem.js';

export function parse<T extends z.ZodTypeAny>(schema: T, data: unknown): z.infer<T> {
  const r = schema.safeParse(data);
  if (!r.success) {
    throw new ProblemError(
      422,
      'Validation failed',
      undefined,
      r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    );
  }
  return r.data;
}

const enc = (s: string) => new TextEncoder().encode(s);

export async function issueToken(ctx: AppContext, creatorId: string, ttlSec = 7 * 86_400) {
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(creatorId)
    .setIssuer('silteme')
    .setIssuedAt()
    .setExpirationTime(`${ttlSec}s`)
    .sign(enc(ctx.cfg.JWT_SECRET));
  return { token, ttlSec };
}

export async function requireCreator(ctx: AppContext, req: FastifyRequest): Promise<string> {
  const h = req.headers.authorization;
  if (!h?.startsWith('Bearer ')) throw unauthorized();
  try {
    const { payload } = await jwtVerify(h.slice(7), enc(ctx.cfg.JWT_SECRET), { issuer: 'silteme' });
    if (!payload.sub) throw unauthorized();
    req.log = req.log.child({ user_id: payload.sub });
    return payload.sub;
  } catch {
    throw unauthorized('Invalid or expired token');
  }
}

export function idempotencyKey(req: FastifyRequest): string {
  const k = req.headers['idempotency-key'];
  if (typeof k !== 'string' || k.length < 8 || k.length > 64) {
    throw new ProblemError(422, 'Validation failed', 'Idempotency-Key header (8–64 chars) is required');
  }
  return k;
}

/** Fixed-window per-IP + per-route limiter backed by the shared cache (Redis in prod → works across pods). */
export async function rateLimit(
  ctx: AppContext,
  req: FastifyRequest,
  reply: FastifyReply,
  route: string,
  perMin: number,
) {
  const window = Math.floor(Date.now() / 60_000);
  const n = await ctx.cache.incr(`rl:${req.ip}:${route}:${window}`, 61);
  if (n > perMin) {
    reply.header('Retry-After', String(60 - (Math.floor(Date.now() / 1000) % 60)));
    throw new ProblemError(429, 'Too Many Requests', 'Rate limit exceeded');
  }
}
