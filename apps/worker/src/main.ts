// BullMQ worker: Telegram notifications, receipts, lead magnets, click flush, order expiry.
// Never serves HTTP (AGENTS.md folder boundaries). Each job is idempotent (jobId + provider idempotency keys).
// Extracts W3C traceparent from job payload so API → Redis/BullMQ → Worker → external API share one trace_id.
import { writeFile } from 'node:fs/promises';
import { Worker } from 'bullmq';
import { createRuntime } from '@silteme/api/bootstrap';
import { runJob } from '@silteme/api/jobs';
import { currentTraceMeta, extractContextFromCarrier, recordJob, withSpan } from '@silteme/api/metrics';
import { QUEUE_NAME, extractJobTraceCarrier, type JobName } from '@silteme/api/queue';

const rt = await createRuntime();
if (!rt.redis) throw new Error('REDIS_URL is required for the worker');
const { ctx } = rt;

function logJson(level: 'info' | 'error', msg: string, fields: Record<string, unknown> = {}) {
  const line = JSON.stringify({
    level,
    service: 'silteme-worker',
    time: new Date().toISOString(),
    ...currentTraceMeta(),
    msg,
    ...fields,
  });
  if (level === 'error') console.error(line);
  else console.warn(line);
}

const worker = new Worker(
  QUEUE_NAME,
  async (job) => {
    const started = performance.now();
    const { carrier, payload } = extractJobTraceCarrier(job.data);
    const parentCtx = extractContextFromCarrier(carrier);
    await withSpan(
      `worker.job.${job.name}`,
      {
        attributes: {
          'messaging.system': 'bullmq',
          'messaging.destination': QUEUE_NAME,
          'job.id': job.id ?? '',
        },
      },
      async () => {
        await runJob(ctx, job.name as JobName, payload);
        const ms = Math.round(performance.now() - started);
        recordJob(job.name, 'completed', ms);
        logJson('info', 'job done', { job: job.name, id: job.id, ms });
      },
      parentCtx,
    );
  },
  { connection: rt.redis.duplicate(), concurrency: Number(process.env.WORKER_CONCURRENCY ?? 20) },
);

worker.on('failed', (job, err) => {
  recordJob(job?.name ?? 'unknown', 'failed');
  logJson('error', 'job failed', {
    job: job?.name,
    id: job?.id,
    attempts: job?.attemptsMade,
    err: err.message,
  });
});

// Liveness heartbeat for the Kubernetes exec probe (the worker serves no HTTP).
// The file is refreshed only while the Redis connection is usable.
const HEARTBEAT = process.env.WORKER_HEARTBEAT_FILE ?? '/tmp/worker-alive';
const beat = setInterval(() => {
  if (rt.redis?.status === 'ready') void writeFile(HEARTBEAT, String(Date.now())).catch(() => undefined);
}, 10_000);
beat.unref();

// Periodic jobs (deduplicated across replicas by BullMQ job schedulers).
const { Queue } = await import('bullmq');
const q = new Queue(QUEUE_NAME, { connection: rt.redis });
await q.upsertJobScheduler('flush_clicks', { every: 5_000 }, { name: 'flush_clicks', data: {} });
await q.upsertJobScheduler('expire_orders', { every: 60_000 }, { name: 'expire_orders', data: {} });

for (const sig of ['SIGTERM', 'SIGINT'] as const) {
  process.on(sig, async () => {
    clearInterval(beat);
    await worker.close(); // finish in-flight jobs
    await q.close();
    await rt.close();
    process.exit(0);
  });
}
logJson('info', 'worker started', { queue: QUEUE_NAME });
