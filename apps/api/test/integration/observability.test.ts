import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestEnv, sellerWithProduct, type TestEnv } from '../helpers.js';

describe('Observability & trace_id propagation (#30)', () => {
  let env: TestEnv;
  beforeEach(async () => {
    env = await createTestEnv();
  });
  afterEach(async () => {
    await env.close();
  });

  it('propagates incoming W3C traceparent trace_id through API response and error payloads', async () => {
    const s = await sellerWithProduct(env, {}, 'otelshop');
    const incomingTraceId = '4bf92f3577b34da6a3ce929d0e0e4736';
    const traceparent = `00-${incomingTraceId}-00f067aa0ba902b7-01`;

    const ok = await env.app.inject({
      method: 'GET',
      url: `/v1/public/pages/${s.handle}`,
      headers: { traceparent },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.headers['traceparent-id']).toBe(incomingTraceId);
    expect(String(ok.headers.traceparent)).toMatch(new RegExp(`^00-${incomingTraceId}-[0-9a-f]{16}-01$`));

    // Error responses include the same trace_id in RFC 7807 Problem JSON for log/trace correlation.
    const missing = await env.app.inject({
      method: 'GET',
      url: '/v1/public/pages/nonexistent_handle_xyz',
      headers: { traceparent },
    });
    expect(missing.statusCode).toBe(404);
    expect(missing.json().trace_id).toBe(incomingTraceId);
    expect(missing.headers['traceparent-id']).toBe(incomingTraceId);
  });

  it('mints a fresh W3C trace_id when no incoming traceparent is provided', async () => {
    const res = await env.app.inject({ method: 'GET', url: '/healthz' });
    expect(res.statusCode).toBe(200);
    expect(String(res.headers['traceparent-id'])).toMatch(/^[0-9a-f]{32}$/);
    expect(String(res.headers.traceparent)).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/);
  });
});
