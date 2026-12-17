// Every external call goes through a named policy: timeout → retry (exp backoff + jitter) → circuit breaker.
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
    execute: (fn) => policy.execute(({ signal }) => fn(signal)),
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
