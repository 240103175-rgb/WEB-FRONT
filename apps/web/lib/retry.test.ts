import { describe, expect, it } from 'vitest';
import { isRetryable, withRetry, type Attempt } from './retry';

const noSleep = async () => {};

describe('withRetry (postmortem-01 action item 2)', () => {
  it('retries 503 and network errors, then returns the success', async () => {
    const seq: Attempt<string>[] = [
      { status: 503, retryAfterSec: 5 },
      { status: undefined },
      { data: 'order', status: 201 },
    ];
    const retries: number[] = [];
    const r = await withRetry(async () => seq.shift()!, { sleep: noSleep, onRetry: (n) => retries.push(n) });
    expect(r.data).toBe('order');
    expect(retries).toEqual([1, 2]);
  });

  it('does not retry client errors or the Kaspi fallback 409', async () => {
    for (const status of [400, 409, 422, 429]) {
      let calls = 0;
      await withRetry(async () => (calls++, { status }), { sleep: noSleep });
      expect(calls).toBe(1);
    }
  });

  it('gives up after the schedule and waits min(schedule, Retry-After)', async () => {
    const waits: number[] = [];
    let calls = 0;
    const r = await withRetry(async () => (calls++, { status: 503, retryAfterSec: 1.5 }), {
      sleep: async (ms) => void waits.push(ms),
    });
    expect(calls).toBe(4);
    expect(r.status).toBe(503);
    expect(waits).toEqual([1000, 1500, 1500]);
  });

  it('classifies attempts', () => {
    expect(isRetryable({ status: 503 })).toBe(true);
    expect(isRetryable({ status: 0 })).toBe(true);
    expect(isRetryable({ status: 500 })).toBe(false);
    expect(isRetryable({ data: 1, status: 201 })).toBe(false);
  });
});
