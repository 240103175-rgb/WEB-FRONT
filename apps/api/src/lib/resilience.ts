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
    isOpen: () => breaker.state === CircuitState.Open,
  };
}

export class UpstreamUnavailable extends Error {
  constructor(
    public readonly upstream: string,
    cause?: unknown,
  ) {
    super(`${upstream} unavailable`, { cause });
  }
}
