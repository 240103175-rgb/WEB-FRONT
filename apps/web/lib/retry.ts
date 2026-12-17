// Retry a write while the API says "temporarily unavailable" (503) or the network drops.
// Safe only with an Idempotency-Key that stays the same across attempts: the server returns the order an
// earlier attempt already created instead of a second one (postmortem-01: a "failed" write may still commit).

export interface Attempt<T> {
  data?: T;
  status?: number; // undefined = network error
  retryAfterSec?: number;
  error?: unknown;
}

export const RETRY_DELAYS_MS = [1000, 2000, 4000];

export function isRetryable(a: Attempt<unknown>): boolean {
  return a.data === undefined && (a.status === undefined || a.status === 0 || a.status === 503);
}

export async function withRetry<T>(
  attempt: () => Promise<Attempt<T>>,
  opts: { onRetry?: (n: number) => void; sleep?: (ms: number) => Promise<void>; delays?: number[] } = {},
): Promise<Attempt<T>> {
  const { onRetry, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), delays = RETRY_DELAYS_MS } = opts;
  let last = await attempt();
  for (let i = 0; i < delays.length && isRetryable(last); i++) {
    onRetry?.(i + 1);
    // Honour Retry-After but never make a waiting buyer sit longer than our own schedule.
    await sleep(Math.min(delays[i]!, (last.retryAfterSec ?? Infinity) * 1000));
    last = await attempt();
  }
  return last;
}
