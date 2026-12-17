import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { analyzeIncident } from '../src/oncall/analyzer.ts';
import { collectEvidence } from '../src/oncall/collector.ts';
import { formatEvidenceMarkdown, formatTelegramHtml } from '../src/oncall/formatter.ts';
import { extractTraceIds, redactPii } from '../src/oncall/redact.ts';
import { createOnCallHandler, createOnCallServer } from '../src/oncall/server.ts';
import type { AlertWebhook, OnCallPorts, TriageModel, TriageReport } from '../src/oncall/types.ts';

const REPO = resolve(import.meta.dirname, '../..');

function makeWebhook(overrides: Partial<AlertWebhook> = {}): AlertWebhook {
  return {
    status: 'firing',
    receiver: 'oncall-fanout',
    groupLabels: { alertname: 'SiltemePublicPageSlowTTFB' },
    commonLabels: {
      alertname: 'SiltemePublicPageSlowTTFB',
      severity: 'critical',
      service: 'silteme-api',
      runbook: 'RB-02',
    },
    commonAnnotations: {
      summary: 'Public page p95 latency > 500ms for buyer +77019998877',
      description: 'p95 reached 540ms',
    },
    alerts: [
      {
        status: 'firing',
        labels: {
          alertname: 'SiltemePublicPageSlowTTFB',
          severity: 'critical',
          service: 'silteme-api',
          runbook: 'RB-02',
        },
        annotations: {
          summary: 'Public page p95 latency > 500ms for buyer +77019998877',
          description: 'p95 reached 540ms',
        },
        fingerprint: 'fp-slow-1',
      },
    ],
    ...overrides,
  };
}

function makeFakePorts(overrides: Partial<OnCallPorts> = {}): OnCallPorts & { sent: string[] } {
  const sent: string[] = [];
  const traceId = '4bf92f3577b34da6a3ce929d0e0e4736';
  return {
    sent,
    metrics: {
      async instantQuery(q) {
        if (q.includes('5xx')) return 0.2;
        if (q.includes('0.95')) return 540;
        if (q.includes('cache_requests')) return 72.5;
        return 120;
      },
    },
    logs: {
      async recentErrors() {
        return [
          {
            timestamp: '2026-12-17T09:00:00Z',
            service: 'silteme-api',
            level: 'error',
            message:
              'cache miss storm for dana@example.com phone +77011234567 Bearer secret.jwt.token sk_live_abc123',
            traceId,
          },
        ];
      },
    },
    traces: {
      async findByTraceIds(ids) {
        return ids.map((id) => ({
          traceId: id,
          rootService: 'silteme-api',
          rootName: 'GET /v1/public/pages/:handle',
          durationMs: 545,
          hasError: true,
        }));
      },
      async recentErrorTraces() {
        return [];
      },
    },
    git: {
      async recentCommits() {
        return [
          {
            sha: 'abc1234',
            subject: 'feat(api): tweak page cache ttl',
            author: 'dev',
            date: '2026-12-17',
            files: ['apps/api/src/services/pages.ts'],
          },
        ];
      },
      async recentDiffStat() {
        return 'apps/api/src/services/pages.ts | 12 +++---\n1 file changed';
      },
    },
    notifier: {
      async sendHtml(html) {
        sent.push(html);
      },
    },
    ...overrides,
  };
}

describe('PII & secret redaction (#31)', () => {
  it('redacts phones, emails, tokens, Stripe keys, and query secrets', () => {
    const raw =
      'buyer +77011234567 email test@silteme.kz Bearer eyJhbGciOi.abc.def sk_test_99999 ?token=supersecret 123456789:ABCDEF12345678901234567890';
    const clean = redactPii(raw);
    expect(clean).not.toContain('+77011234567');
    expect(clean).not.toContain('test@silteme.kz');
    expect(clean).not.toContain('eyJhbGciOi');
    expect(clean).not.toContain('sk_test_99999');
    expect(clean).not.toContain('supersecret');
    expect(clean).not.toContain('ABCDEF12345678901234567890');
    expect(extractTraceIds(['trace 4bf92f3577b34da6a3ce929d0e0e4736 ok'])).toEqual([
      '4bf92f3577b34da6a3ce929d0e0e4736',
    ]);
  });
});

describe('Read-only AI On-Call evidence collection & analysis (#31)', () => {
  it('builds a PII-free evidence packet with suspected cause, trace IDs, and recent commits', async () => {
    const ports = makeFakePorts();
    const packet = await collectEvidence(makeWebhook(), ports);
    const report = await analyzeIncident(packet);
    const html = formatTelegramHtml(packet, report);
    const md = formatEvidenceMarkdown(packet, report);

    expect(packet.collectionErrors).toEqual([]);
    expect(report.correlatedCommits).toContain('abc1234 feat(api): tweak page cache ttl');
    expect(report.traceIds).toContain('4bf92f3577b34da6a3ce929d0e0e4736');
    expect(report.confidence).toBe('high');
    expect(report.runbook).toBe('RB-02');
    expect(html).toContain('FIRING');
    expect(html).toContain('abc1234');
    expect(html).not.toContain('+77011234567');
    expect(html).not.toContain('+77019998877');
    expect(html).not.toContain('dana@example.com');
    expect(html).not.toContain('sk_live_abc123');
    expect(md).toContain('Strictly read-only triage');
    expect(md).toContain('apps/api/src/services/pages.ts');
  });

  it('degrades gracefully when Prometheus, Loki, Tempo, and AI model all fail', async () => {
    const failingModel: TriageModel = {
      async triage() {
        throw new Error('gemini timeout');
      },
    };
    const ports = makeFakePorts({
      metrics: {
        async instantQuery() {
          throw new Error('prom down');
        },
      },
      logs: {
        async recentErrors() {
          throw new Error('loki down');
        },
      },
      traces: {
        async findByTraceIds() {
          throw new Error('tempo down');
        },
        async recentErrorTraces() {
          throw new Error('tempo down');
        },
      },
      model: failingModel,
    });

    const handler = createOnCallHandler({ secret: 's3cr3t', ports });
    const res = await handler.processPayload(makeWebhook());
    expect(res.deduplicated).toBe(false);
    expect(res.packet!.collectionErrors.length).toBeGreaterThanOrEqual(3);
    expect(res.report!.source).toBe('heuristic');
    expect(res.report!.modelNote).toContain('gemini timeout');
    expect(ports.sent).toHaveLength(1);
    expect(ports.sent[0]).toContain('Partial telemetry warnings');
  });

  it('uses AI model output when available and deduplicates repeated alert fingerprints', async () => {
    const aiModel: TriageModel = {
      async triage(_p, baseline): Promise<TriageReport> {
        return { ...baseline, suspectedCause: 'AI confirmed Redis cache miss storm', source: 'ai' };
      },
    };
    let clock = 1_000_000;
    const ports = makeFakePorts({ model: aiModel });
    const handler = createOnCallHandler({
      secret: 's3cr3t',
      ports,
      cooldownMs: 60_000,
      now: () => clock,
    });

    const first = await handler.processPayload(makeWebhook());
    expect(first.deduplicated).toBe(false);
    expect(first.report!.source).toBe('ai');
    expect(ports.sent).toHaveLength(1);

    clock += 10_000;
    const dup = await handler.processPayload(makeWebhook());
    expect(dup.deduplicated).toBe(true);
    expect(ports.sent).toHaveLength(1);

    clock += 65_000;
    const afterCooldown = await handler.processPayload(makeWebhook());
    expect(afterCooldown.deduplicated).toBe(false);
    expect(ports.sent).toHaveLength(2);
  });
});

describe('On-Call webhook HTTP server & SLO rules SLA (< 2 min) (#31)', () => {
  let closeServer: (() => Promise<void>) | undefined;
  afterEach(async () => {
    if (closeServer) await closeServer();
    closeServer = undefined;
  });

  it('enforces shared secret auth and processes Alertmanager webhook over HTTP', async () => {
    const ports = makeFakePorts();
    const server = createOnCallServer({ secret: 'top-secret-token', ports });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
    closeServer = () => new Promise<void>((r) => server.close(() => r()));
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('no port');
    const base = `http://127.0.0.1:${addr.port}`;

    const health = await fetch(`${base}/healthz`);
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ ok: true, mode: 'read-only' });

    const unauth = await fetch(`${base}/webhook/alertmanager`, {
      method: 'POST',
      body: JSON.stringify(makeWebhook()),
    });
    expect(unauth.status).toBe(401);

    const ok = await fetch(`${base}/webhook/alertmanager`, {
      method: 'POST',
      headers: { authorization: 'Bearer top-secret-token', 'content-type': 'application/json' },
      body: JSON.stringify(makeWebhook()),
    });
    expect(ok.status).toBe(200);
    const body = (await ok.json()) as { ok: boolean; deduplicated: boolean; collectionMs: number };
    expect(body.ok).toBe(true);
    expect(body.deduplicated).toBe(false);
    expect(body.collectionMs).toBeLessThan(5000);
    expect(ports.sent).toHaveLength(1);
  });

  it('SLO alert rules and Alertmanager timing stay strictly under the 2-minute SLA', () => {
    const rules = readFileSync(resolve(REPO, 'infra/otel/alerts/slo-rules.yaml'), 'utf8');
    const am = readFileSync(resolve(REPO, 'infra/otel/alertmanager.yml'), 'utf8');
    const forDurations = [...rules.matchAll(/for:\s*(\d+)([sm])/g)].map(([, n, u]) =>
      u === 'm' ? Number(n) * 60 : Number(n),
    );
    expect(forDurations.length).toBeGreaterThanOrEqual(8);
    for (const sec of forDurations) expect(sec).toBeLessThanOrEqual(60);
    expect(am).toContain('group_wait: 15s');
    expect(am).toContain('telegram_configs:');
    expect(am).toContain('/webhook/alertmanager');
  });
});
