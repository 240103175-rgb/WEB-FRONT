import cors from '@fastify/cors';
import Fastify, { type FastifyInstance } from 'fastify';
import { trace } from '@opentelemetry/api';
import type { AppContext } from './context.js';
import { ProblemError } from './lib/problem.js';
import { authRoutes } from './routes/auth.js';
import { uploadRoutes } from './routes/uploads.js';
import { meRoutes } from './routes/me.js';
import { publicRoutes } from './routes/public.js';
import { webhookRoutes } from './routes/webhooks.js';

declare module 'fastify' {
  interface FastifyRequest {
    rawBody?: string;
  }
}

function traceId(): string | undefined {
  const span = trace.getActiveSpan();
  return span?.spanContext().traceId;
}

export async function buildApp(ctx: AppContext, opts: { logger?: boolean } = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: opts.logger
      ? {
          level: ctx.cfg.LOG_LEVEL,
          // Structured JSON logs; never log PII or secrets (AGENTS.md).
          redact: {
            paths: [
              'req.headers.authorization',
              'req.headers.cookie',
              'req.headers["stripe-signature"]',
              'req.headers["x-telegram-bot-api-secret-token"]',
              'req.query.token',
            ],
            censor: '[redacted]',
          },
          mixin: () => ({ trace_id: traceId() }),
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
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key'],
    maxAge: 600,
  });

  app.setErrorHandler((error, req, reply) => {
    const err = error as Error & { statusCode?: number };
    const isProblem = err instanceof ProblemError;
    const status = isProblem ? err.status : (err.statusCode ?? 500);
    if (status >= 500) req.log.error({ err }, 'unhandled error');
    const body = {
      type: 'about:blank',
      title: isProblem ? err.title : status >= 500 ? 'Internal Server Error' : err.message,
      status,
      detail: isProblem ? err.detail : undefined,
      errors: isProblem ? err.errors : undefined,
      trace_id: traceId(),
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

  app.addHook('onSend', async (_req, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    const t = traceId();
    if (t) reply.header('traceparent-id', t);
  });

  // Probes: liveness is process-only; readiness checks the DB (never a load-test target).
  app.get('/healthz', async () => ({ ok: true }));
  app.get('/readyz', async (_req, reply) => {
    try {
      await ctx.database.query('SELECT 1');
      return { ok: true };
    } catch {
      return reply.status(503).send({ ok: false });
    }
  });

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
