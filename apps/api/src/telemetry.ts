// OpenTelemetry bootstrap — loaded with `node --import ./dist/telemetry.js` BEFORE the app so auto-instrumentation
// patches http, fastify, pg/postgres, ioredis and undici (fetch to Stripe/Telegram/Resend/Gemini).
// Trace context propagates Ingress (traceparent) → Web → API → DB/Redis/BullMQ → Worker → external APIs.
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { OTLPLogExporter } from '@opentelemetry/exporter-logs-otlp-http';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { Resource } from '@opentelemetry/resources';
import { BatchLogRecordProcessor } from '@opentelemetry/sdk-logs';
import { PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import { NodeSDK } from '@opentelemetry/sdk-node';

export function startTelemetry(defaultServiceName = 'silteme-api'): NodeSDK | null {
  if (!process.env.OTEL_EXPORTER_OTLP_ENDPOINT || process.env.OTEL_SDK_DISABLED === 'true') {
    return null;
  }
  const sdk = new NodeSDK({
    resource: new Resource({
      'service.name': process.env.OTEL_SERVICE_NAME ?? defaultServiceName,
      'service.version': process.env.APP_VERSION ?? 'dev',
      'deployment.environment': process.env.DEPLOY_ENV ?? 'local',
      'service.namespace': 'silteme',
    }),
    traceExporter: new OTLPTraceExporter(),
    metricReader: new PeriodicExportingMetricReader({
      exporter: new OTLPMetricExporter(),
      exportIntervalMillis: Number(process.env.OTEL_METRIC_EXPORT_INTERVAL_MS ?? 15_000),
    }),
    logRecordProcessors: [new BatchLogRecordProcessor(new OTLPLogExporter())],
    instrumentations: [
      getNodeAutoInstrumentations({
        '@opentelemetry/instrumentation-fs': { enabled: false },
        '@opentelemetry/instrumentation-pino': { enabled: true }, // injects trace_id/span_id into JSON logs
        '@opentelemetry/instrumentation-http': {
          ignoreIncomingRequestHook: (req) =>
            req.url === '/healthz' || req.url === '/readyz' || req.url === '/healthz/db',
        },
      }),
    ],
  });
  sdk.start();
  process.on('SIGTERM', () => void sdk.shutdown());
  return sdk;
}

if (process.env.OTEL_AUTOSTART !== 'false') {
  startTelemetry(process.env.OTEL_SERVICE_NAME ?? 'silteme-api');
}
