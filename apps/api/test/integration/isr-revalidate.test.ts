// E-1 (eng-review): a failed ISR revalidation must be visible, not swallowed.
// Invariant 4 says every page write triggers ISR revalidation; if that call fails, on-call
// needs a log line and a metric, otherwise stale pages are served with no signal.
import { metrics, type Attributes } from '@opentelemetry/api';
import {
  AggregationTemporality,
  InMemoryMetricExporter,
  MeterProvider,
  PeriodicExportingMetricReader,
} from '@opentelemetry/sdk-metrics';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createTestEnv, sellerWithProduct, type TestEnv } from '../helpers.js';

const exporter = new InMemoryMetricExporter(AggregationTemporality.CUMULATIVE);
const reader = new PeriodicExportingMetricReader({ exporter, exportIntervalMillis: 60_000 });
const provider = new MeterProvider({ readers: [reader] });
metrics.setGlobalMeterProvider(provider);

async function externalCalls(upstream: string, outcome: string): Promise<number> {
  await reader.forceFlush();
  const points = exporter
    .getMetrics()
    .flatMap((rm) => rm.scopeMetrics)
    .flatMap((sm) => sm.metrics)
    .filter((m) => m.descriptor.name === 'silteme_external_api_calls_total')
    .flatMap((m): Array<{ attributes: Attributes; value: unknown }> => m.dataPoints)
    .filter((dp) => dp.attributes.upstream === upstream && dp.attributes.outcome === outcome);
  return Math.max(0, ...points.map((dp) => Number(dp.value)));
}

/** Wait for the fire-and-forget revalidation promise chain to settle. */
const settle = () => new Promise((r) => setTimeout(r, 20));

let env: TestEnv;
beforeAll(async () => {
  env = await createTestEnv();
});
afterAll(async () => {
  await env.close();
  await provider.shutdown();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('ISR revalidation after a page write (E-1)', () => {
  it('logs a structured error and counts an error when revalidation fails', async () => {
    const s = await sellerWithProduct(env, {}, 'isr_fail_shop');
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    env.rt.ctx.revalidateWeb = () => Promise.reject(new Error('web returned 500'));

    const res = await env.app.inject({
      method: 'PATCH',
      url: '/v1/me/page',
      headers: s.auth,
      payload: { bio: 'x' },
    });
    expect(res.statusCode).toBe(200); // the write itself still succeeds (degrade gracefully)
    await settle();

    const lines = errors.mock.calls.map((c) => String(c[0]));
    const line = lines.find((l) => l.includes('isr_revalidate_failed'));
    expect(line).toBeDefined();
    const entry = JSON.parse(line!);
    expect(entry).toMatchObject({ level: 'error', event: 'isr_revalidate_failed', handle: 'isr_fail_shop' });
    expect(entry.error).toContain('web returned 500');
    expect(await externalCalls('web-revalidate', 'error')).toBeGreaterThanOrEqual(1);
  });

  it('counts a successful revalidation as ok and logs nothing', async () => {
    const s = await sellerWithProduct(env, {}, 'isr_ok_shop');
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const tags: string[] = [];
    env.rt.ctx.revalidateWeb = async (h) => {
      tags.push(h);
    };

    await env.app.inject({ method: 'PATCH', url: '/v1/me/page', headers: s.auth, payload: { bio: 'y' } });
    await settle();

    expect(tags).toContain('isr_ok_shop');
    expect(errors.mock.calls.filter((c) => String(c[0]).includes('isr_revalidate'))).toHaveLength(0);
    expect(await externalCalls('web-revalidate', 'ok')).toBeGreaterThanOrEqual(1);
  });
});
