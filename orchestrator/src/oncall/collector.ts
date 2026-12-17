// Parallel, bounded read-only evidence collector for firing SLO alerts (#31).
// Every upstream call is fault-isolated: if Prometheus/Loki/Tempo is down, we still emit a partial packet.
import { extractTraceIds, redactPii } from './redact.ts';
import type {
  AlertItem,
  AlertWebhook,
  EvidencePacket,
  LogEntry,
  MetricSnapshot,
  OnCallPorts,
  RecentCommit,
  TraceSummary,
} from './types.ts';

const SLO_QUERIES: { name: string; unit: string; query: string }[] = [
  {
    name: 'http_5xx_rate_pct',
    unit: '%',
    query:
      '100 * sum(rate(silteme_http_requests_total{status_class="5xx"}[2m])) / clamp_min(sum(rate(silteme_http_requests_total[2m])), 1e-6)',
  },
  {
    name: 'public_page_p95_ms',
    unit: 'ms',
    query:
      'histogram_quantile(0.95, sum by (le) (rate(silteme_http_request_duration_ms_bucket{http_route="/v1/public/pages/:handle"}[2m])))',
  },
  {
    name: 'cache_hit_ratio_pct',
    unit: '%',
    query:
      '100 * sum(rate(silteme_cache_requests_total{namespace="public_page", outcome="hit"}[5m])) / clamp_min(sum(rate(silteme_cache_requests_total{namespace="public_page"}[5m])), 1e-6)',
  },
  {
    name: 'open_circuit_breakers',
    unit: 'count',
    query: 'sum(max by (upstream) (silteme_circuit_breaker_open))',
  },
  {
    name: 'http_rps',
    unit: 'req/s',
    query: 'sum(rate(silteme_http_requests_total[1m]))',
  },
];

function primaryAlert(webhook: AlertWebhook): AlertItem {
  const firing = webhook.alerts.find((a) => a.status === 'firing');
  return firing ?? webhook.alerts[0]!;
}

function buildAlertMeta(webhook: AlertWebhook, alert: AlertItem): EvidencePacket['alert'] {
  const labels = { ...webhook.commonLabels, ...alert.labels };
  const annotations = { ...webhook.commonAnnotations, ...alert.annotations };
  const name = labels.alertname ?? 'UnknownAlert';
  const service = labels.service ?? 'silteme-api';
  const fingerprint =
    alert.fingerprint ?? `${name}:${service}:${labels.severity ?? 'warning'}:${alert.status}`;
  return {
    name,
    status: alert.status,
    severity: labels.severity ?? 'warning',
    service,
    summary: redactPii(annotations.summary ?? name),
    description: redactPii(annotations.description ?? ''),
    runbook: labels.runbook ?? 'RB-01',
    fingerprint,
    startsAt: alert.startsAt,
    generatorURL: alert.generatorURL ?? webhook.externalURL,
  };
}

async function safe<T>(label: string, fn: () => Promise<T>, fallback: T, errors: string[]): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    errors.push(`${label}: ${e instanceof Error ? e.message : String(e)}`);
    return fallback;
  }
}

async function collectMetrics(ports: OnCallPorts, errors: string[]): Promise<MetricSnapshot[]> {
  return Promise.all(
    SLO_QUERIES.map(async (q) => ({
      name: q.name,
      unit: q.unit,
      query: q.query,
      value: await safe(`prometheus:${q.name}`, () => ports.metrics.instantQuery(q.query), null, errors),
    })),
  );
}

function sanitizeLogs(logs: LogEntry[]): LogEntry[] {
  return logs.map((l) => ({
    ...l,
    message: redactPii(l.message).slice(0, 320),
  }));
}

export async function collectEvidence(webhook: AlertWebhook, ports: OnCallPorts): Promise<EvidencePacket> {
  const t0 = performance.now();
  const alertMeta = buildAlertMeta(webhook, primaryAlert(webhook));
  const errors: string[] = [];

  const [metrics, rawLogs, commits, diffStat] = await Promise.all([
    collectMetrics(ports, errors),
    safe('loki', () => ports.logs.recentErrors(alertMeta.service, 10, 15), [] as LogEntry[], errors),
    safe('git:log', () => ports.git.recentCommits(5), [] as RecentCommit[], errors),
    safe('git:diff', () => ports.git.recentDiffStat(3), '', errors),
  ]);

  const errorLogs = sanitizeLogs(rawLogs);
  const traceIds = [
    ...new Set([
      ...errorLogs.map((l) => l.traceId).filter((v): v is string => Boolean(v)),
      ...extractTraceIds(errorLogs.map((l) => l.message)),
    ]),
  ].slice(0, 5);

  const traces = await safe(
    'tempo',
    async () => {
      const byId = traceIds.length ? await ports.traces.findByTraceIds(traceIds) : [];
      return byId.length ? byId : await ports.traces.recentErrorTraces(alertMeta.service, 5);
    },
    [] as TraceSummary[],
    errors,
  );

  return {
    collectedAt: new Date().toISOString(),
    collectionMs: Math.round(performance.now() - t0),
    alert: alertMeta,
    metrics,
    errorLogs,
    traces,
    recentCommits: commits,
    recentDiffStat: redactPii(diffStat).slice(0, 1200),
    collectionErrors: errors,
  };
}
