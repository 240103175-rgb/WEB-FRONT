// Async work (Telegram, email, AI, click flush) never runs in the HTTP request path.
// BullMQ in dev/prod; InlineQueue in tests (jobs are recorded and drained explicitly).
// W3C traceparent is attached on enqueue so API → Redis/BullMQ → Worker share one trace_id.
import type { Queue as BullQueue } from 'bullmq';
import { injectCarrier, recordJob } from './metrics.js';

export type JobMap = {
  notify_seller_order: { orderId: string };
  send_receipt: { orderId: string };
  send_lead_magnet: { leadId: string };
  flush_clicks: Record<string, never>;
  expire_orders: Record<string, never>;
};
export type JobName = keyof JobMap;

export interface JobQueue {
  enqueue<N extends JobName>(name: N, data: JobMap[N], opts?: { jobId?: string }): Promise<void>;
}

export function attachTraceCarrier<T extends Record<string, unknown>>(
  data: T,
): T & { _otel?: Record<string, string> } {
  const carrier = injectCarrier();
  return Object.keys(carrier).length ? { ...data, _otel: carrier } : data;
}

export function extractJobTraceCarrier(data: unknown): {
  carrier: Record<string, string>;
  payload: unknown;
} {
  if (data && typeof data === 'object' && '_otel' in data) {
    const { _otel, ...rest } = data as Record<string, unknown> & { _otel?: Record<string, string> };
    return { carrier: _otel ?? {}, payload: rest };
  }
  return { carrier: {}, payload: data };
}

export class InlineQueue implements JobQueue {
  readonly jobs: { name: JobName; data: unknown; trace?: Record<string, string> }[] = [];
  async enqueue<N extends JobName>(name: N, data: JobMap[N]) {
    const carrier = injectCarrier();
    this.jobs.push({ name, data, ...(Object.keys(carrier).length ? { trace: carrier } : {}) });
    recordJob(name, 'enqueued');
  }
  async drain(handler: (name: JobName, data: unknown) => Promise<void>) {
    while (this.jobs.length) {
      const job = this.jobs.shift()!;
      await handler(job.name, job.data);
    }
  }
}

export const QUEUE_NAME = 'silteme';

/** BullMQ rejects ':' in custom job ids (#77); ids stay deterministic so retries still dedupe. */
export function toBullJobId(jobId: string | undefined): string | undefined {
  return jobId === undefined ? undefined : jobId.replaceAll(':', '_');
}

export class BullJobQueue implements JobQueue {
  constructor(private readonly q: BullQueue) {}
  async enqueue<N extends JobName>(name: N, data: JobMap[N], opts: { jobId?: string } = {}) {
    await this.q.add(name, attachTraceCarrier(data), {
      jobId: toBullJobId(opts.jobId),
      attempts: 5,
      backoff: { type: 'exponential', delay: 1000 },
      removeOnComplete: 1000,
      removeOnFail: 5000,
    });
    recordJob(name, 'enqueued');
  }
}
