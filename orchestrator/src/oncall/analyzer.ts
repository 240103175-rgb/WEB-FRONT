// Read-only incident correlator & AI triage synthesizer (#31).
// Deterministic heuristics always produce a grounded baseline; an optional read-only LLM
// refines the hypothesis using ONLY facts in the EvidencePacket (never mutates prod).
import type { EvidencePacket, TriageModel, TriageReport } from './types.ts';

interface Rule {
  match: RegExp;
  cause: (p: EvidencePacket) => string;
  checks: string[];
  mitigations: string[];
  pathHints: RegExp;
}

const RULES: Rule[] = [
  {
    match: /CacheHitRatio|PublicPage.*TTFB/i,
    cause: (p) => {
      const hit = metricVal(p, 'cache_hit_ratio_pct');
      const p95 = metricVal(p, 'public_page_p95_ms');
      return `Public page latency elevated${p95 !== null ? ` (p95=${p95.toFixed(0)}ms)` : ''}${hit !== null ? ` with cache hit ratio ${hit.toFixed(1)}%` : ''}. Likely Redis cache miss storm, over-frequent version invalidation, or Postgres read contention.`;
    },
    checks: [
      'Check Grafana USE dashboard: Redis hit ratio & PgBouncer waiting clients',
      'Inspect Tempo slow traces for /v1/public/pages/:handle (cache.public_page span)',
      'Verify no tight loop calling invalidatePage() or Redis evictions',
    ],
    mitigations: [
      'Human decision: verify Redis memory/maxmemory-policy and TTL (600s)',
      'Human decision: if triggered after recent deploy, rollback deployment via GitHub Environment',
    ],
    pathHints: /services\/pages|lib\/cache|routes\/public|next\.config/,
  },
  {
    match: /CheckoutError|HighErrorRate/i,
    cause: (p) => {
      const err = metricVal(p, 'http_5xx_rate_pct');
      const sample = p.errorLogs[0]?.message;
      return `API 5xx spike${err !== null ? ` (${err.toFixed(2)}%)` : ''}${sample ? `; top error: "${sample.slice(0, 120)}"` : ''}. Correlate with recent commits touching routes/services or DB connectivity.`;
    },
    checks: [
      'Open Loki error logs filtered by trace_id from this packet',
      'Check /readyz status across api pods (kubectl get pods -n silteme-prod)',
      'Confirm PgBouncer pool saturation and external API breaker states',
    ],
    mitigations: [
      'Human decision: if correlated with latest release SHA, execute helm rollback',
      'Human decision: scale API deployment replicas if CPU-bound',
    ],
    pathHints: /apps\/api\/src\/(routes|services|db)/,
  },
  {
    match: /ExternalBreakerOpen/i,
    cause: () =>
      'Upstream external API circuit breaker opened after consecutive timeouts/5xx. Silteme resilience policy is isolating the outage (Stripe open → Kaspi fallback active).',
    checks: [
      'Check upstream status page (Stripe / Telegram / Resend / Gemini)',
      'Verify Kaspi checkout path remains healthy on Business & SLO dashboard',
      'Inspect external.* spans in Tempo for timeout vs 5xx status',
    ],
    mitigations: [
      'No code rollback needed if upstream outage is confirmed; monitor half-open recovery (30s)',
      'Human decision: post status banner if outage lasts > 10m',
    ],
    pathHints: /apps\/api\/src\/integrations|lib\/resilience/,
  },
  {
    match: /QueueFailures/i,
    cause: () =>
      'BullMQ worker jobs are failing repeatedly (Telegram notifications, Resend receipts, or click flush). Orders remain persisted in Postgres.',
    checks: [
      'Inspect silteme-worker logs in Loki for job name and error reason',
      'Verify REDIS_URL connectivity and external API rate limits (429)',
    ],
    mitigations: [
      'Human decision: replay failed jobs from BullMQ dead-letter queue once dependency recovers',
    ],
    pathHints: /apps\/worker|jobs\/handlers|lib\/queue/,
  },
  {
    match: /DbPoolSaturation|ServiceDown/i,
    cause: () =>
      'Infrastructure saturation or scrape target down (Postgres/PgBouncer pool wait or pod crashloop).',
    checks: [
      'Inspect pod events and container restarts (read-only: kubectl describe pod)',
      'Check PgBouncer active/waiting pools and long-running Postgres queries',
    ],
    mitigations: ['Human decision: inspect OOMKilled / CrashLoopBackOff before scaling or rolling back'],
    pathHints: /infra\/|db\/|drizzle\//,
  },
];

function metricVal(p: EvidencePacket, name: string): number | null {
  return p.metrics.find((m) => m.name === name)?.value ?? null;
}

function correlateCommits(packet: EvidencePacket, hint: RegExp): string[] {
  const matched = packet.recentCommits
    .filter((c) => c.files.some((f) => hint.test(f)))
    .map((c) => `${c.sha} ${c.subject}`);
  if (matched.length) return matched.slice(0, 3);
  return packet.recentCommits.slice(0, 2).map((c) => `${c.sha} ${c.subject}`);
}

export function heuristicTriage(packet: EvidencePacket): TriageReport {
  const rule = RULES.find((r) => r.match.test(packet.alert.name)) ?? RULES[1]!;
  const traceIds = [
    ...new Set([
      ...packet.traces.map((t) => t.traceId),
      ...packet.errorLogs.map((l) => l.traceId).filter((v): v is string => Boolean(v)),
    ]),
  ].slice(0, 5);
  const correlatedCommits = correlateCommits(packet, rule.pathHints);
  const hasTelemetry = packet.errorLogs.length > 0 || packet.traces.length > 0;
  return {
    alertName: packet.alert.name,
    severity: packet.alert.severity,
    suspectedCause: rule.cause(packet),
    confidence: hasTelemetry && correlatedCommits.length > 0 ? 'high' : hasTelemetry ? 'medium' : 'low',
    correlatedCommits,
    traceIds,
    readOnlyChecks: rule.checks,
    humanMitigations: rule.mitigations,
    runbook: packet.alert.runbook,
    source: 'heuristic',
  };
}

export async function analyzeIncident(packet: EvidencePacket, model?: TriageModel): Promise<TriageReport> {
  const baseline = heuristicTriage(packet);
  if (!model || packet.alert.status === 'resolved') return baseline;
  try {
    return await model.triage(packet, baseline);
  } catch (e) {
    return {
      ...baseline,
      modelNote: `AI fallback to heuristic: ${e instanceof Error ? e.message : String(e)}`,
    };
  }
}
