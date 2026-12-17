// Every external call goes through a named policy: timeout → retry (exp backoff + jitter) → circuit breaker.
import { SpanKind } from '@opentelemetry/api';
import {
  ConsecutiveBreaker,
  ExponentialBackoff,
  TimeoutStrategy,
  circuitBreaker,
  handleAll,
  retry,
  timeout,
  wrap,
  CircuitState,
} from 'cockatiel';
import { recordExternalCall, withSpan } from './metrics.js';

export interface PolicyOptions {
  timeoutMs?: number;
  retries?: number;
  breakerThreshold?: number;
  halfOpenAfterMs?: number;
}

export interface Resilient {
  execute<T>(fn: (signal: AbortSignal) => Promise<T>): Promise<T>;
  isOpen(): boolean;
  readonly name: string;
}

export function createPolicy(name: string, opts: PolicyOptions = {}): Resilient {
  const { timeoutMs = 5000, retries = 3, breakerThreshold = 5, halfOpenAfterMs = 30_000 } = opts;
  const breaker = circuitBreaker(handleAll, {
    halfOpenAfter: halfOpenAfterMs,
    breaker: new ConsecutiveBreaker(breakerThreshold),
  });
  // cockatiel keeps state === Open until the next execute() after halfOpenAfter, and only that call moves it
  // to HalfOpen. Callers that skip execute() while isOpen() (checkout → Kaspi fallback) would then never
  // send the trial call, and the provider stays "down" until a restart (game day #2, postmortem-02).
  let openedAt = 0;
  breaker.onBreak(() => {
    openedAt = Date.now();
  });
  const retryPolicy = retry(handleAll, {
    maxAttempts: retries,
    // ExponentialBackoff uses "decorrelated jitter" by default.
    backoff: new ExponentialBackoff({ initialDelay: 100, maxDelay: 2000 }),
  });
  const timeoutPolicy = timeout(timeoutMs, TimeoutStrategy.Aggressive);
  const policy = wrap(breaker, retryPolicy, timeoutPolicy);
  return {
    name,
    execute: (fn) =>
      withSpan(
        `external.${name}`,
        { kind: SpanKind.CLIENT, attributes: { 'peer.service': name } },
        async () => {
          const t0 = performance.now();
          try {
            const out = await policy.execute(({ signal }) => fn(signal));
            recordExternalCall(name, 'ok', performance.now() - t0, breaker.state === CircuitState.Open);
            return out;
          } catch (err) {
            recordExternalCall(name, 'error', performance.now() - t0, breaker.state === CircuitState.Open);
            throw err;
          }
        },
      ),
    isOpen: () => breaker.state === CircuitState.Open && Date.now() - openedAt < halfOpenAfterMs,
  };
}

/**
 * Fail-fast gate for writes while the database is down (postmortem-01 action item 1).
 * After a DB-unavailable error, writes get an immediate 503 instead of queueing inside the driver until the
 * client times out; one trial request per `probeEveryMs` still goes through, and any write that completes
 * (status < 500) or a passing readiness check opens the gate again.
 */
export function createDbGate(opts: { probeEveryMs?: number; now?: () => number } = {}) {
  const { probeEveryMs = 2000, now = Date.now } = opts;
  let down = false;
  let lastTrial = 0;
  return {
    markDown() {
      if (!down) lastTrial = now();
      down = true;
    },
    markUp() {
      down = false;
    },
    get down() {
      return down;
    },
    /** true = reject this request now; false = let it run (healthy, or this is the trial request). */
    shouldReject(): boolean {
      if (!down) return false;
      const t = now();
      if (t - lastTrial >= probeEveryMs) {
        lastTrial = t;
        return false;
      }
      return true;
    },
  };
}

// Errors that mean "the database is unreachable right now", not "this request is wrong".
// Found in the 2026-12-17 game day (docs/infra/postmortem-01.md): they surfaced as 500 + "unhandled error".
const DB_UNAVAILABLE_CODES = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'CONNECT_TIMEOUT', // postgres.js connect_timeout
  'CONNECTION_CLOSED',
  'CONNECTION_ENDED',
  'CONNECTION_DESTROYED',
  '57P01', // admin_shutdown
  '57P02', // crash_shutdown
  '57P03', // cannot_connect_now (starting up / in recovery)
  '08000', // connection_exception
  '08001', // sqlclient_unable_to_establish_sqlconnection
  '08003', // connection_does_not_exist
  '08006', // connection_failure
]);

export function isDbUnavailable(err: unknown): boolean {
  for (let e: unknown = err, depth = 0; e && depth < 4; depth++) {
    const code = (e as { code?: unknown }).code;
    if (typeof code === 'string' && DB_UNAVAILABLE_CODES.has(code)) return true;
    e = (e as { cause?: unknown }).cause;
  }
  return false;
}

/** Rejects after `ms` so a probe answers "not ready" quickly instead of hanging on a dead socket. */
export function withDeadline<T>(p: Promise<T>, ms: number): Promise<T> {
  let t: NodeJS.Timeout | undefined;
  return Promise.race([
    p,
    new Promise<never>((_, rej) => {
      t = setTimeout(() => rej(Object.assign(new Error(`deadline ${ms}ms`), { code: 'ETIMEDOUT' })), ms);
    }),
  ]).finally(() => clearTimeout(t));
}
