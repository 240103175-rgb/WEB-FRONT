// OpenTelemetry RED + domain metrics and W3C traceparent helpers.
// Safe with or without NodeSDK enabled (uses the global no-op meter/tracer when OTel is off).
import { randomBytes } from 'node:crypto';
import {
  SpanKind,
  SpanStatusCode,
  TraceFlags,
  context,
  metrics,
  propagation,
  trace,
  type Context,
  type SpanContext,
} from '@opentelemetry/api';

const METER_NAME = 'silteme';
const TRACER_NAME = 'silteme';
const TRACEPARENT_RE = /^00-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/i;

function meter() {
  return metrics.getMeter(METER_NAME);
}

export function tracer() {
  return trace.getTracer(TRACER_NAME);
}

// Lazy instrument cache so tests can swap MeterProvider without stale handles.
function instruments() {
  const m = meter();
  return {
    httpRequests: m.createCounter('silteme_http_requests_total', {
      description: 'Total HTTP requests served by route and status class',
    }),
    httpDuration: m.createHistogram('silteme_http_request_duration_ms', {
      description: 'HTTP request duration in milliseconds',
      unit: 'ms',
      advice: { explicitBucketBoundaries: [5, 15, 30, 50, 100, 150, 300, 500, 1000, 2500, 5000] },
    }),
    httpActive: m.createUpDownCounter('silteme_http_active_requests', {
      description: 'In-flight HTTP requests',
    }),
    cacheRequests: m.createCounter('silteme_cache_requests_total', {
      description: 'Cache lookup outcomes (hit/miss)',
    }),
    checkouts: m.createCounter('silteme_checkout_total', {
      description: 'Checkout attempts by payment method and outcome',
    }),
    orderTransitions: m.createCounter('silteme_order_transitions_total', {
      description: 'Order state machine transitions',
    }),
    webhooks: m.createCounter('silteme_webhook_events_total', {
      description: 'Incoming webhook events by provider and outcome',
    }),
    externalCalls: m.createCounter('silteme_external_api_calls_total', {
      description: 'Outbound external API calls by upstream and outcome',
    }),
    externalDuration: m.createHistogram('silteme_external_api_duration_ms', {
      description: 'Outbound external API latency in milliseconds',
      unit: 'ms',
      advice: { explicitBucketBoundaries: [25, 50, 100, 250, 500, 1000, 2500, 5000, 15000] },
    }),
    breakerOpen: m.createGauge('silteme_circuit_breaker_open', {
      description: '1 when circuit breaker is open, 0 when closed',
    }),
    dbUnavailable: m.createCounter('silteme_db_unavailable_total', {
      description: 'Requests answered 503 because the database is unreachable (kind=error|fast_fail)',
    }),
    queueJobs: m.createCounter('silteme_queue_jobs_total', {
      description: 'BullMQ job lifecycle counters',
    }),
    queueJobDuration: m.createHistogram('silteme_queue_job_duration_ms', {
      description: 'BullMQ job processing time in milliseconds',
      unit: 'ms',
      advice: { explicitBucketBoundaries: [10, 50, 100, 250, 500, 1000, 5000, 15000] },
    }),
  };
}

export function statusClass(status: number): string {
  if (status >= 500) return '5xx';
  if (status >= 400) return '4xx';
  if (status >= 300) return '3xx';
  if (status >= 200) return '2xx';
  return '1xx';
}

export function recordHttpRequest(method: string, route: string, status: number, durationMs: number) {
  const ins = instruments();
  const attrs = {
    'http.request.method': method,
    'http.route': route,
    'http.response.status_code': status,
    status_class: statusClass(status),
  };
  ins.httpRequests.add(1, attrs);
  ins.httpDuration.record(durationMs, attrs);
}

export function trackActiveHttp(delta: 1 | -1) {
  instruments().httpActive.add(delta);
}

export function recordCacheOutcome(namespace: string, outcome: 'hit' | 'miss') {
  instruments().cacheRequests.add(1, { namespace, outcome });
}

export function recordCheckout(
  paymentMethod: 'stripe' | 'kaspi',
  outcome: 'created' | 'conflict' | 'degraded' | 'error',
) {
  instruments().checkouts.add(1, { payment_method: paymentMethod, outcome });
}

export function recordOrderTransition(from: string, to: string, paymentMethod: string) {
  instruments().orderTransitions.add(1, { from, to, payment_method: paymentMethod });
}

export function recordWebhook(
  provider: 'stripe' | 'telegram',
  outcome: 'processed' | 'duplicate' | 'invalid_sig',
) {
  instruments().webhooks.add(1, { provider, outcome });
}

export function recordDbUnavailable(kind: 'error' | 'fast_fail') {
  instruments().dbUnavailable.add(1, { kind });
}

export function recordExternalCall(
  upstream: string,
  outcome: 'ok' | 'error',
  durationMs: number,
  breakerOpen: boolean,
) {
  const ins = instruments();
  ins.externalCalls.add(1, { upstream, outcome });
  ins.externalDuration.record(durationMs, { upstream, outcome });
  ins.breakerOpen.record(breakerOpen ? 1 : 0, { upstream });
}

export function recordJob(job: string, outcome: 'enqueued' | 'completed' | 'failed', durationMs?: number) {
  const ins = instruments();
  ins.queueJobs.add(1, { job, outcome });
  if (durationMs !== undefined) ins.queueJobDuration.record(durationMs, { job, outcome });
}

// ── W3C Trace Context propagation (Ingress → Web → API → Redis/BullMQ → Worker → External API) ──

export function parseTraceparent(header: string | undefined): SpanContext | null {
  if (!header) return null;
  const m = TRACEPARENT_RE.exec(header.trim());
  if (!m) return null;
  const [, traceId, spanId, flagsHex] = m;
  if (!traceId || !spanId || !flagsHex) return null;
  if (/^0+$/.test(traceId) || /^0+$/.test(spanId)) return null;
  return {
    traceId: traceId.toLowerCase(),
    spanId: spanId.toLowerCase(),
    traceFlags: Number.parseInt(flagsHex, 16) & TraceFlags.SAMPLED,
    isRemote: true,
  };
}

export function formatTraceparent(sc: Pick<SpanContext, 'traceId' | 'spanId' | 'traceFlags'>): string {
  const flags = (sc.traceFlags & TraceFlags.SAMPLED).toString(16).padStart(2, '0');
  return `00-${sc.traceId}-${sc.spanId}-${flags}`;
}

export function newSpanContext(parentTraceId?: string): SpanContext {
  return {
    traceId: parentTraceId ?? randomBytes(16).toString('hex'),
    spanId: randomBytes(8).toString('hex'),
    traceFlags: TraceFlags.SAMPLED,
    isRemote: false,
  };
}

export function extractContextFromCarrier(carrier: Record<string, string | undefined>): Context {
  const extracted = propagation.extract(context.active(), carrier);
  if (trace.getSpanContext(extracted)) return extracted;
  const parsed = parseTraceparent(carrier.traceparent ?? carrier.Traceparent);
  if (!parsed) return context.active();
  return trace.setSpanContext(context.active(), parsed);
}

export function injectCarrier(): Record<string, string> {
  const carrier: Record<string, string> = {};
  propagation.inject(context.active(), carrier);
  if (!carrier.traceparent) {
    const sc = trace.getSpanContext(context.active());
    if (sc && !/^0+$/.test(sc.traceId)) carrier.traceparent = formatTraceparent(sc);
  }
  return carrier;
}

export function currentTraceMeta(): { trace_id?: string; span_id?: string } {
  const sc = trace.getSpanContext(context.active());
  if (!sc || /^0+$/.test(sc.traceId)) return {};
  return { trace_id: sc.traceId, span_id: sc.spanId };
}

export async function withSpan<T>(
  name: string,
  opts: { kind?: SpanKind; attributes?: Record<string, string | number | boolean> },
  fn: () => Promise<T>,
  parentCtx: Context = context.active(),
): Promise<T> {
  return tracer().startActiveSpan(
    name,
    { kind: opts.kind ?? SpanKind.INTERNAL, attributes: opts.attributes },
    parentCtx,
    async (span) => {
      try {
        const out = await fn();
        span.setStatus({ code: SpanStatusCode.OK });
        return out;
      } catch (err) {
        span.setStatus({
          code: SpanStatusCode.ERROR,
          message: err instanceof Error ? err.message : String(err),
        });
        if (err instanceof Error) span.recordException(err);
        throw err;
      } finally {
        span.end();
      }
    },
  );
}
