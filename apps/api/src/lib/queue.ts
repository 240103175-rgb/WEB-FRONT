// Async work (Telegram, email, AI, click flush) never runs in the HTTP request path.
// BullMQ in dev/prod; InlineQueue in tests (jobs are recorded and drained explicitly).
import type { Queue as BullQueue } from 'bullmq';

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

export class InlineQueue implements JobQueue {
  readonly jobs: { name: JobName; data: unknown }[] = [];
  async enqueue<N extends JobName>(name: N, data: JobMap[N]) {
    this.jobs.push({ name, data });
  }
  async drain(handler: (name: JobName, data: unknown) => Promise<void>) {
    while (this.jobs.length) {
      const job = this.jobs.shift()!;
      await handler(job.name, job.data);
    }
  }
}

export const QUEUE_NAME = 'silteme';

export class BullJobQueue implements JobQueue {
  constructor(private readonly q: BullQueue) {}
  async enqueue<N extends JobName>(name: N, data: JobMap[N], opts: { jobId?: string } = {}) {
    await this.q.add(name, data, {
      jobId: opts.jobId,
      attempts: 5,
      backoff: { type: 'exponential', delay: 1000 },
      removeOnComplete: 1000,
      removeOnFail: 5000,
    });
  }
}
