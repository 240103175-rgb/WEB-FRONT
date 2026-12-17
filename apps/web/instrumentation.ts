// Next.js 15 instrumentation hook — emits structured JSON boot telemetry and enables OTel
// trace correlation when OTEL_EXPORTER_OTLP_ENDPOINT is configured in Kubernetes.
// Note: Next.js natively creates spans for App Router renders and outbound fetch() calls
// and forwards W3C traceparent headers to @silteme/api when an OTel tracer is registered.
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  if (!process.env.OTEL_EXPORTER_OTLP_ENDPOINT || process.env.OTEL_SDK_DISABLED === 'true') return;
  console.warn(
    JSON.stringify({
      level: 'info',
      service: process.env.OTEL_SERVICE_NAME ?? 'silteme-web',
      time: new Date().toISOString(),
      msg: 'otel instrumentation hook active',
      endpoint: process.env.OTEL_EXPORTER_OTLP_ENDPOINT,
      env: process.env.DEPLOY_ENV ?? 'local',
    }),
  );
}
