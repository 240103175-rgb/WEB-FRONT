// Regression for #77: BullMQ rejects custom job ids containing ':' ("Custom Id cannot contain :").
// The fake below applies the same rule as bullmq Job.validateOptions, so the test fails the way prod did.
import type { Queue as BullQueue } from 'bullmq';
import { describe, expect, it } from 'vitest';
import { BullJobQueue } from '../../src/lib/queue.js';

function fakeBullQueue() {
  const added: { name: string; jobId?: string }[] = [];
  const q = {
    async add(name: string, _data: unknown, opts: { jobId?: string } = {}) {
      if (opts.jobId !== undefined) {
        // Same check as bullmq 5.x Job.validateOptions for custom ids.
        if (opts.jobId.includes(':') && opts.jobId.split(':').length !== 3) {
          throw new Error('Custom Id cannot contain :');
        }
        if (/^\d+$/.test(opts.jobId)) throw new Error('Custom Id cannot be integers');
      }
      added.push({ name, jobId: opts.jobId });
      return {};
    },
  };
  return { q: q as unknown as BullQueue, added };
}

describe('BullJobQueue job ids (#77)', () => {
  it.each([
    'magnet:0193f2c4-1111-7000-8000-000000000001',
    'new:0193f2c4-2222-7000-8000-000000000002',
    'receipt:abc',
  ])('accepts the ids the routes build (%s)', async (jobId) => {
    const { q, added } = fakeBullQueue();
    await expect(
      new BullJobQueue(q).enqueue('send_receipt', { orderId: 'x' }, { jobId }),
    ).resolves.toBeUndefined();
    expect(added).toHaveLength(1);
  });

  it('keeps ids deterministic, so a retried request still dedupes to the same job', async () => {
    const { q, added } = fakeBullQueue();
    const queue = new BullJobQueue(q);
    await queue.enqueue('send_lead_magnet', { leadId: 'l1' }, { jobId: 'magnet:l1' });
    await queue.enqueue('send_lead_magnet', { leadId: 'l1' }, { jobId: 'magnet:l1' });
    expect(added[0]!.jobId).toBe(added[1]!.jobId);
    expect(added[0]!.jobId).not.toContain(':');
  });

  it('keeps distinct ids distinct', async () => {
    const { q, added } = fakeBullQueue();
    const queue = new BullJobQueue(q);
    await queue.enqueue('notify_seller_order', { orderId: 'o1' }, { jobId: 'paid:o1' });
    await queue.enqueue('notify_seller_order', { orderId: 'o1' }, { jobId: 'fulfilled:o1' });
    expect(added[0]!.jobId).not.toBe(added[1]!.jobId);
  });
});
