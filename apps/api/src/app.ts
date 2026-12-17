import cors from '@fastify/cors';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import { context, trace } from '@opentelemetry/api';
import type { AppContext } from './context.js';
import {
  currentTraceMeta,
  extractContextFromCarrier,
  formatTraceparent,
  newSpanContext,
  parseTraceparent,
  recordDbUnavailable,
  recordHttpRequest,
  trackActiveHttp,
} from './lib/metrics.js';
import { ProblemError } from './lib/problem.js';
import { createDbGate, isDbUnavailable, withDeadline } from './lib/resilience.js';
import { authRoutes } from './routes/auth.js';
import { uploadRoutes } from './routes/uploads.js';
import { meRoutes } from './routes/me.js';
import { publicRoutes } from './routes/public.js';
import { webhookRoutes } from './routes/webhooks.js';

declare module 'fastify' {
  interface FastifyRequest {
    rawBody?: string;
    otelStartMs?: number;
    traceMeta?: { traceId: string; spanId: string; traceparent: string };
  }
}

const PROBE_ROUTES = new Set(['/healthz', '/readyz', '/healthz/db']);
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function activeTraceId(): string | undefined {
  return currentTraceMeta().trace_id;
}

function resolveTraceMeta(headerVal: string | string[] | undefined) {
  const active = trace.getActiveSpan()?.spanContext();
  if (active && !/^0+$/.test(active.traceId)) {
    return {
      traceId: active.traceId,
      spanId: active.spanId,
      traceparent: formatTraceparent(active),
    };
  }
  const raw = Array.isArray(headerVal) ? headerVal[0] : headerVal;
  const incoming = parseTraceparent(raw);
  const sc = incoming ? newSpanContext(incoming.traceId) : newSpanContext();
  return {
    traceId: sc.traceId,
    spanId: sc.spanId,
    traceparent: formatTraceparent(sc),
  };
}

export async function buildApp(ctx: AppContext, opts: { logger?: boolean } = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: opts.logger
      ? {
          level: ctx.cfg.LOG_LEVEL,
          base: { service: 'silteme-api' },
          // Structured JSON logs; never log PII or secrets (AGENTS.md).
          redact: {
            paths: [
              'req.headers.authorization',
              'req.headers.cookie',
              'req.headers["stripe-signature"]',
              'req.headers["x-telegram-bot-api-secret-token"]',
              'req.query.token',
              'buyer.phone',
              'buyer.email',
              'phone',
              'email',
            ],
            censor: '[redacted]',
          },
          mixin: () => currentTraceMeta(),
        }
      : false,
    bodyLimit: 256 * 1024,
    trustProxy: true,
    genReqId: () => crypto.randomUUID(),
  });

  // Keep raw body: webhook signatures are verified over the exact bytes BEFORE parsing.
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (req, body, done) => {
    req.rawBody = body as string;
    if (!body) return done(null, {});
    try {
      done(null, JSON.parse(body as string));
    } catch {
      done(new ProblemError(400, 'Bad Request', 'Malformed JSON'), undefined);
    }
  });

  // navigator.sendBeacon can only send CORS-safelisted types, so beacons arrive as text/plain JSON.
  app.addContentTypeParser('text/plain', { parseAs: 'string' }, (req, body, done) => {
    req.rawBody = body as string;
    try {
      done(null, body ? JSON.parse(body as string) : {});
    } catch {
      done(new ProblemError(400, 'Bad Request', 'Malformed JSON'), undefined);
    }
  });

  await app.register(cors, {
    origin: [ctx.cfg.APP_URL, ...ctx.cfg.CORS_EXTRA_ORIGINS.split(',').filter(Boolean)],
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key', 'traceparent', 'tracestate'],
    exposedHeaders: ['traceparent', 'traceparent-id'],
    maxAge: 600,
  });

  app.addHook('onRequest', (req, _reply, done) => {
    req.otelStartMs = performance.now();
    trackActiveHttp(1);
    const meta = resolveTraceMeta(req.headers.traceparent);
    req.traceMeta = meta;
    req.log = req.log.child({ trace_id: meta.traceId, span_id: meta.spanId });
    const carrier = { traceparent: meta.traceparent };
    context.with(extractContextFromCarrier(carrier), () => done());
  });

  // A dependency outage, not a bug: tell clients to retry (same Idempotency-Key) instead of a 500.
  const dbGate = createDbGate();
  const sendDbUnavailable = (req: FastifyRequest, reply: FastifyReply, retryAfterSec: number) =>
    reply
      .status(503)
      .header('Retry-After', String(retryAfterSec))
      .type('application/problem+json')
      .send({
        type: 'about:blank',
        title: 'Service Unavailable',
        status: 503,
        detail: 'Temporarily unavailable. Retry with the same Idempotency-Key.',
        trace_id: req.traceMeta?.traceId ?? activeTraceId(),
      });

  // While the DB is known to be down, writes fail fast (no 5 s hang in the driver's reconnect queue).
  app.addHook('onRequest', async (req, reply) => {
    if (SAFE_METHODS.has(req.method) || !dbGate.shouldReject()) return;
    recordDbUnavailable('fast_fail');
    return sendDbUnavailable(req, reply, 2);
  });

  app.setErrorHandler((error, req, reply) => {
    const err = error as Error & { statusCode?: number };
    const isProblem = err instanceof ProblemError;
    if (!isProblem && isDbUnavailable(err)) {
      dbGate.markDown();
      recordDbUnavailable('error');
      req.log.warn({ code: (err as { code?: string }).code }, 'database unavailable');
      void sendDbUnavailable(req, reply, 5);
      return;
    }
    const status = isProblem ? err.status : (err.statusCode ?? 500);
    if (status >= 500) req.log.error({ err }, 'unhandled error');
    const body = {
      type: 'about:blank',
      title: isProblem ? err.title : status >= 500 ? 'Internal Server Error' : err.message,
      status,
      detail: isProblem ? err.detail : undefined,
      errors: isProblem ? err.errors : undefined,
      trace_id: req.traceMeta?.traceId ?? activeTraceId(),
      ...(isProblem ? err.extra : {}),
    };
    void reply.status(status).type('application/problem+json').send(body);
  });
  app.setNotFoundHandler((_req, reply) => {
    void reply
      .status(404)
      .type('application/problem+json')
      .send({ type: 'about:blank', title: 'Not Found', status: 404 });
  });

  app.addHook('onSend', async (req, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    const meta = req.traceMeta;
    const t = meta?.traceId ?? activeTraceId();
    if (t) reply.header('traceparent-id', t);
    if (meta?.traceparent) reply.header('traceparent', meta.traceparent);
  });

  app.addHook('onResponse', async (req, reply) => {
    trackActiveHttp(-1);
    const route = req.routeOptions?.url ?? 'unmatched';
    if (!SAFE_METHODS.has(req.method) && reply.statusCode < 500) dbGate.markUp();
    if (PROBE_ROUTES.has(route)) return;
    const durationMs = req.otelStartMs !== undefined ? performance.now() - req.otelStartMs : 0;
    recordHttpRequest(req.method, route, reply.statusCode, durationMs);
  });

  // Probes (never a load-test target). Liveness is process-only. #86: readiness must NOT fail on the
  // shared DB — every replica loses it at once, the Service empties and cached public reads die too.
  // Readiness still pings the DB to drive the write gate (writes fail fast with 503 + Retry-After);
  // /healthz/db is the deep check for alerts and dashboards.
  const pingDb = async () => {
    try {
      await withDeadline(ctx.database.query('SELECT 1'), 1000);
      dbGate.markUp();
      return true;
    } catch {
      dbGate.markDown();
      return false;
    }
  };
  app.get('/healthz', async () => ({ ok: true }));
  app.get('/readyz', async () => ({ ok: true, db: (await pingDb()) ? 'up' : 'down' }));
  app.get('/healthz/db', async (_req, reply) =>
    (await pingDb()) ? { ok: true } : reply.status(503).send({ ok: false }),
  );

  await app.register(
    async (v1) => {
      await authRoutes(v1, ctx);
      await publicRoutes(v1, ctx);
      await meRoutes(v1, ctx);
      await uploadRoutes(v1, ctx);
      await webhookRoutes(v1, ctx);
    },
    { prefix: '/v1' },
  );
  return app;
}
