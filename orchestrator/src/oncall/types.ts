// Strictly read-only AI On-Call Responder domain types and Zod schemas (#31).
// Every port here is read-only (metrics/logs/traces/git) plus one notification sink (Telegram).
import { z } from 'zod';

export const AlertItemSchema = z.object({
  status: z.enum(['firing', 'resolved']).default('firing'),
  labels: z.record(z.string()).default({}),
  annotations: z.record(z.string()).default({}),
  startsAt: z.string().optional(),
  endsAt: z.string().optional(),
  generatorURL: z.string().optional(),
  fingerprint: z.string().optional(),
});

export const AlertWebhookSchema = z.object({
  status: z.enum(['firing', 'resolved']).default('firing'),
  receiver: z.string().optional(),
  groupLabels: z.record(z.string()).default({}),
  commonLabels: z.record(z.string()).default({}),
  commonAnnotations: z.record(z.string()).default({}),
  externalURL: z.string().optional(),
  alerts: z.array(AlertItemSchema).min(1),
});

export type AlertItem = z.infer<typeof AlertItemSchema>;
export type AlertWebhook = z.infer<typeof AlertWebhookSchema>;

export interface MetricSnapshot {
  name: string;
  query: string;
  value: number | null;
  unit: string;
}

export interface LogEntry {
  timestamp: string;
  service: string;
  level: string;
  message: string;
  traceId?: string;
}

export interface TraceSummary {
  traceId: string;
  rootService: string;
  rootName: string;
  durationMs: number;
  hasError: boolean;
}

export interface RecentCommit {
  sha: string;
  subject: string;
  author: string;
  date: string;
  files: string[];
}

export interface EvidencePacket {
  collectedAt: string;
  collectionMs: number;
  alert: {
    name: string;
    status: 'firing' | 'resolved';
    severity: string;
    service: string;
    summary: string;
    description: string;
    runbook: string;
    fingerprint: string;
    startsAt?: string;
    generatorURL?: string;
  };
  metrics: MetricSnapshot[];
  errorLogs: LogEntry[];
  traces: TraceSummary[];
  recentCommits: RecentCommit[];
  recentDiffStat: string;
  collectionErrors: string[];
}

export interface TriageReport {
  alertName: string;
  severity: string;
  suspectedCause: string;
  confidence: 'high' | 'medium' | 'low';
  correlatedCommits: string[];
  traceIds: string[];
  readOnlyChecks: string[];
  humanMitigations: string[];
  runbook: string;
  source: 'ai' | 'heuristic';
  modelNote?: string;
}

// ── Strictly Read-Only Ports (zero mutating/deploy/kubectl/git-write capabilities) ──────────

export interface MetricsReader {
  instantQuery(promql: string): Promise<number | null>;
}

export interface LogsReader {
  recentErrors(service: string, windowMinutes: number, limit: number): Promise<LogEntry[]>;
}

export interface TracesReader {
  findByTraceIds(traceIds: string[]): Promise<TraceSummary[]>;
  recentErrorTraces(service: string, limit: number): Promise<TraceSummary[]>;
}

export interface GitReader {
  recentCommits(limit: number): Promise<RecentCommit[]>;
  recentDiffStat(commitsBack: number): Promise<string>;
}

export interface TriageModel {
  triage(packet: EvidencePacket, baseline: TriageReport): Promise<TriageReport>;
}

export interface AlertNotifier {
  sendHtml(html: string, packet: EvidencePacket, report: TriageReport): Promise<void>;
}

export interface OnCallPorts {
  metrics: MetricsReader;
  logs: LogsReader;
  traces: TracesReader;
  git: GitReader;
  model?: TriageModel;
  notifier: AlertNotifier;
}
