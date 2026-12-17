// OpenTelemetry bootstrap for the BullMQ worker.
// Run with `tsx --import ./src/telemetry.ts src/main.ts` so HTTP/Redis/PG are patched before boot.
import { startTelemetry } from '@silteme/api/telemetry';

startTelemetry(process.env.OTEL_SERVICE_NAME ?? 'silteme-worker');
