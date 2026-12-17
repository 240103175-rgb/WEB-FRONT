// Resend transactional email (lead magnets, receipts). SPF/DKIM/DMARC for silteme.kz: docs/infra/dns.md.
import { createPolicy, type Resilient } from '../lib/resilience.js';

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  idempotencyKey: string;
}

export interface EmailGateway {
  readonly policy: Resilient;
  send(msg: EmailMessage): Promise<void>;
}

export class LiveResend implements EmailGateway {
  readonly policy = createPolicy('resend', { timeoutMs: 5000, retries: 3 });
  constructor(
    private readonly apiKey: string,
    private readonly from: string,
  ) {}
  async send(m: EmailMessage) {
    await this.policy.execute(async (signal) => {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        signal,
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': m.idempotencyKey,
        },
        body: JSON.stringify({ from: this.from, to: [m.to], subject: m.subject, html: m.html }),
      });
      if (!res.ok) throw new Error(`resend ${res.status}`);
    });
  }
}

export class MockResend implements EmailGateway {
  readonly policy = createPolicy('resend-mock', { timeoutMs: 1000, retries: 1 });
  readonly sent: EmailMessage[] = [];
  async send(m: EmailMessage) {
    this.sent.push(m);
  }
}
