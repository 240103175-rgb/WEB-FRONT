#!/usr/bin/env tsx
// AI On-Call Responder CLI (#31):
//   oncall serve               — start Alertmanager/Grafana webhook server (default port 4100)
//   oncall simulate [--out f]  — run a local read-only triage drill with a realistic firing SLO alert
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildRealOnCallPorts, ConsoleAlertNotifier, LocalGitReader } from './adapters.ts';
import { analyzeIncident } from './analyzer.ts';
import { collectEvidence } from './collector.ts';
import { formatEvidenceMarkdown, formatTelegramHtml } from './formatter.ts';
import { createOnCallServer } from './server.ts';
import type { AlertWebhook, OnCallPorts } from './types.ts';

const PKG = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const REPO = resolve(process.env.ORCH_REPO ?? resolve(PKG, '..'));

const SAMPLE_ALERT: AlertWebhook = {
  status: 'firing',
  receiver: 'oncall-fanout',
  groupLabels: { alertname: 'SiltemePublicPageSlowTTFB', service: 'silteme-api' },
  commonLabels: {
    alertname: 'SiltemePublicPageSlowTTFB',
    severity: 'warning',
    service: 'silteme-api',
    slo: 'latency',
    runbook: 'RB-02',
  },
  commonAnnotations: {
    summary: 'Public storefront API p95 latency > 150ms SLO',
    description: 'Public page p95 latency reached 240ms over the last 2m (SLO < 150ms).',
  },
  alerts: [
    {
      status: 'firing',
      labels: {
        alertname: 'SiltemePublicPageSlowTTFB',
        severity: 'warning',
        service: 'silteme-api',
        runbook: 'RB-02',
      },
      annotations: {
        summary: 'Public storefront API p95 latency > 150ms SLO',
        description: 'Public page p95 latency reached 240ms over the last 2m (SLO < 150ms).',
      },
      startsAt: new Date().toISOString(),
      fingerprint: 'sim-public-page-slow-ttfb',
    },
  ],
};

function simulatedPorts(): OnCallPorts {
  const traceId = '4bf92f3577b34da6a3ce929d0e0e4736';
  return {
    metrics: {
      async instantQuery(q) {
        if (q.includes('5xx')) return 0.12;
        if (q.includes('0.95')) return 242;
        if (q.includes('cache_requests')) return 81.4;
        if (q.includes('breaker')) return 0;
        return 145;
      },
    },
    logs: {
      async recentErrors() {
        return [
          {
            timestamp: new Date().toISOString(),
            service: 'silteme-api',
            level: 'warn',
            message: 'cache miss fallback to postgres for handle=aru_shop buyer=+77011234567',
            traceId,
          },
        ];
      },
    },
    traces: {
      async findByTraceIds() {
        return [
          {
            traceId,
            rootService: 'silteme-api',
            rootName: 'GET /v1/public/pages/:handle',
            durationMs: 248,
            hasError: false,
          },
        ];
      },
      async recentErrorTraces() {
        return [];
      },
    },
    git: new LocalGitReader(REPO),
    notifier: new ConsoleAlertNotifier(),
  };
}

async function runSimulate(outPath?: string) {
  const ports = simulatedPorts();
  const packet = await collectEvidence(SAMPLE_ALERT, ports);
  const report = await analyzeIncident(packet);
  const html = formatTelegramHtml(packet, report);
  const md = formatEvidenceMarkdown(packet, report);
  if (outPath) await writeFile(outPath, md, 'utf8');
  console.log('=== TELEGRAM ALERT PREVIEW ===\n' + html + '\n');
  console.log('=== MARKDOWN EVIDENCE PACKET ===\n' + md);
}

async function runServe() {
  const port = Number(process.env.ONCALL_PORT ?? 4100);
  const secret = process.env.ONCALL_WEBHOOK_SECRET ?? 'dev-oncall-secret';
  const ports = buildRealOnCallPorts(REPO);
  const server = createOnCallServer({ secret, ports });
  server.listen(port, '0.0.0.0', () => {
    console.log(JSON.stringify({ level: 'info', service: 'silteme-oncall', mode: 'read-only', port }));
  });
}

async function main(argv: string[]) {
  const [cmd = 'serve', ...rest] = argv;
  if (cmd === 'simulate') {
    const outIdx = rest.indexOf('--out');
    await runSimulate(outIdx >= 0 ? rest[outIdx + 1] : undefined);
    return;
  }
  if (cmd === 'serve') {
    await runServe();
    return;
  }
  throw new Error('usage: oncall serve | simulate [--out file.md]');
}

if (process.argv[1] && /oncall\/cli\.ts$/.test(process.argv[1])) {
  main(process.argv.slice(2)).catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
