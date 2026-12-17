// Idempotency-Key support for retried mutations (checkout, leads, seller transitions). AC-3.1.
import { and, eq } from 'drizzle-orm';
import type { AppContext } from '../context.js';
import { idempotencyKeys } from '../db/schema.js';
import { sha256 } from '../lib/crypto.js';
import { ProblemError } from '../lib/problem.js';

export interface StoredResponse<T> {
  status: number;
  body: T;
  replayed: boolean;
}

export async function withIdempotency<T>(
  ctx: AppContext,
  scope: string,
  key: string,
  request: unknown,
  run: () => Promise<{ status: number; body: T }>,
): Promise<StoredResponse<T>> {
  const requestHash = sha256(JSON.stringify(request));
  const find = () =>
    ctx.db
      .select()
      .from(idempotencyKeys)
      .where(and(eq(idempotencyKeys.scope, scope), eq(idempotencyKeys.key, key)))
      .limit(1);
  const [prev] = await find();
  if (prev) {
    if (prev.requestHash !== requestHash) {
      throw new ProblemError(422, 'Idempotency-Key reuse', 'Same Idempotency-Key used with a different body');
    }
    return { status: prev.statusCode, body: prev.response as T, replayed: true };
  }
  const result = await run();
  if (result.status < 500) {
    const inserted = await ctx.db
      .insert(idempotencyKeys)
      .values({ scope, key, requestHash, statusCode: result.status, response: result.body as object })
      .onConflictDoNothing()
      .returning({ key: idempotencyKeys.key });
    if (!inserted.length) {
      const [winner] = await find(); // lost a race: return the first writer's response
      if (winner) return { status: winner.statusCode, body: winner.response as T, replayed: true };
    }
  }
  return { ...result, replayed: false };
}
