// Real strictly read-only adapters for Prometheus, Loki, Tempo, local Git, Gemini triage, and Telegram (#31).
import { sh, telegramCall } from '../adapters.ts';
import { redactPii } from './redact.ts';
import type {
  AlertNotifier,
  EvidencePacket,
  GitReader,
  LogEntry,
  LogsReader,
  MetricsReader,
  OnCallPorts,
  RecentCommit,
  TraceSummary,
  TracesReader,
  TriageModel,
  TriageReport,
} from './types.ts';

const HTTP_TIMEOUT_MS = 4000;

async function fetchJson<T>(url: string, headers: Record<string, string> = {}): Promise<T> {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(HTTP_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

export class PrometheusHttpReader implements MetricsReader {
  constructor(
    private readonly baseUrl: string,
    private readonly authHeader?: string,
  ) {}
  async instantQuery(promql: string): Promise<number | null> {
    const url = `${this.baseUrl.replace(/\/$/, '')}/api/v1/query?query=${encodeURIComponent(promql)}`;
    const json = await fetchJson<{ data?: { result?: { value?: [number, string] }[] } }>(
      url,
      this.authHeader ? { authorization: this.authHeader } : {},
    );
    const raw = json.data?.result?.[0]?.value?.[1];
    if (raw === undefined) return null;
    const num = Number(raw);
    return Number.isFinite(num) ? num : null;
  }
}

export class LokiHttpReader implements LogsReader {
  constructor(
    private readonly baseUrl: string,
    private readonly authHeader?: string,
  ) {}
  async recentErrors(service: string, windowMinutes: number, limit: number): Promise<LogEntry[]> {
    const endNs = BigInt(Date.now()) * 1_000_000n;
    const startNs = endNs - BigInt(windowMinutes) * 60n * 1_000_000_000n;
    const query = `{service_name="${service.replace(/"/g, '')}"} |= "error"`;
    const url =
      `${this.baseUrl.replace(/\/$/, '')}/loki/api/v1/query_range` +
      `?query=${encodeURIComponent(query)}&start=${startNs}&end=${endNs}&limit=${limit}&direction=backward`;
    const json = await fetchJson<{
      data?: { result?: { stream?: Record<string, string>; values?: [string, string][] }[] };
    }>(url, this.authHeader ? { authorization: this.authHeader } : {});
    const entries: LogEntry[] = [];
    for (const stream of json.data?.result ?? []) {
      for (const [tsNs, line] of stream.values ?? []) {
        entries.push(parseLokiLine(tsNs, line, stream.stream?.service_name ?? service));
      }
    }
    return entries.slice(0, limit);
  }
}

function parseLokiLine(tsNs: string, line: string, fallbackService: string): LogEntry {
  const iso = new Date(Number(BigInt(tsNs) / 1_000_000n)).toISOString();
  try {
    const obj = JSON.parse(line) as Record<string, unknown>;
    return {
      timestamp: iso,
      service: typeof obj.service === 'string' ? obj.service : fallbackService,
      level: String(obj.level ?? 'error'),
      message: redactPii(String(obj.msg ?? obj.message ?? line)),
      traceId: typeof obj.trace_id === 'string' ? obj.trace_id : undefined,
    };
  } catch {
    return { timestamp: iso, service: fallbackService, level: 'error', message: redactPii(line) };
  }
}

export class TempoHttpReader implements TracesReader {
  constructor(
    private readonly baseUrl: string,
    private readonly authHeader?: string,
  ) {}
  async findByTraceIds(traceIds: string[]): Promise<TraceSummary[]> {
    const out: TraceSummary[] = [];
    for (const id of traceIds.slice(0, 3)) {
      try {
        const url = `${this.baseUrl.replace(/\/$/, '')}/api/traces/${encodeURIComponent(id)}`;
        const json = await fetchJson<{ batches?: unknown[] }>(
          url,
          this.authHeader ? { authorization: this.authHeader } : {},
        );
        if (json.batches?.length) {
          out.push({
            traceId: id,
            rootService: 'silteme-api',
            rootName: 'trace',
            durationMs: 0,
            hasError: true,
          });
        }
      } catch {
        // Individual trace misses should not fail the whole packet.
      }
    }
    return out;
  }

  async recentErrorTraces(service: string, limit: number): Promise<TraceSummary[]> {
    const q = `{ resource.service.name="${service.replace(/"/g, '')}" && status=error }`;
    const url = `${this.baseUrl.replace(/\/$/, '')}/api/search?q=${encodeURIComponent(q)}&limit=${limit}`;
    const json = await fetchJson<{
      traces?: { traceID?: string; rootServiceName?: string; rootTraceName?: string; durationMs?: number }[];
    }>(url, this.authHeader ? { authorization: this.authHeader } : {});
    return (json.traces ?? []).map((t) => ({
      traceId: t.traceID ?? 'unknown',
      rootService: t.rootServiceName ?? service,
      rootName: t.rootTraceName ?? 'span',
      durationMs: t.durationMs ?? 0,
      hasError: true,
    }));
  }
}

export class LocalGitReader implements GitReader {
  constructor(private readonly repoDir: string) {}
  async recentCommits(limit: number): Promise<RecentCommit[]> {
    const r = await sh(
      'git',
      ['log', `-n`, String(limit), '--pretty=format:%h%x1f%s%x1f%an%x1f%ad', '--date=short', '--name-only'],
      { cwd: this.repoDir, timeoutMs: 5000 },
    );
    if (r.code !== 0) return [];
    const commits: RecentCommit[] = [];
    let current: RecentCommit | null = null;
    for (const line of r.stdout.split('\n')) {
      if (line.includes('\x1f')) {
        const [sha = '', subject = '', author = '', date = ''] = line.split('\x1f');
        current = { sha, subject, author, date, files: [] };
        commits.push(current);
      } else if (line.trim() && current) {
        current.files.push(line.trim());
      }
    }
    return commits;
  }

  async recentDiffStat(commitsBack: number): Promise<string> {
    const r = await sh('git', ['diff', '--stat', `HEAD~${commitsBack}..HEAD`], {
      cwd: this.repoDir,
      timeoutMs: 5000,
    });
    return r.code === 0 ? r.stdout.trim() : '';
  }
}

export class GeminiTriageModel implements TriageModel {
  constructor(
    private readonly apiKey: string,
    private readonly model = 'gemini-3.1-flash-lite',
  ) {}

  async triage(packet: EvidencePacket, baseline: TriageReport): Promise<TriageReport> {
    const prompt = [
      'You are a strictly READ-ONLY SRE on-call triage assistant for Silteme.',
      'Cite ONLY facts present in the JSON evidence packet below. Never invent metrics, trace IDs, or commits.',
      'Never claim to execute changes. Return compact JSON: {"suspectedCause": string, "confidence": "high"|"medium"|"low", "readOnlyChecks": string[], "humanMitigations": string[]}.',
      JSON.stringify({
        alert: packet.alert,
        metrics: packet.metrics,
        errorLogs: packet.errorLogs.slice(0, 6),
        traces: packet.traces.slice(0, 4),
        recentCommits: packet.recentCommits.slice(0, 4),
      }),
    ].join('\n');

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:generateContent?key=${this.apiKey}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 500 },
      }),
    });
    if (!res.ok) throw new Error(`gemini ${res.status}`);
    const body = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    const raw = body.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    const parsed = JSON.parse(raw) as Partial<TriageReport>;
    return {
      ...baseline,
      suspectedCause: redactPii(parsed.suspectedCause ?? baseline.suspectedCause),
      confidence: parsed.confidence ?? baseline.confidence,
      readOnlyChecks: parsed.readOnlyChecks?.length
        ? parsed.readOnlyChecks.slice(0, 4)
        : baseline.readOnlyChecks,
      humanMitigations: parsed.humanMitigations?.length
        ? parsed.humanMitigations.slice(0, 3)
        : baseline.humanMitigations,
      source: 'ai',
    };
  }
}

export class TelegramAlertNotifier implements AlertNotifier {
  constructor(
    private readonly botToken: string,
    private readonly chatId: number,
  ) {}
  async sendHtml(html: string): Promise<void> {
    await telegramCall(this.botToken, 'sendMessage', {
      chat_id: this.chatId,
      text: html,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
    });
  }
}

export class ConsoleAlertNotifier implements AlertNotifier {
  async sendHtml(html: string): Promise<void> {
    process.stdout.write(`${html}\n`);
  }
}

export function buildRealOnCallPorts(repoDir: string, env = process.env): OnCallPorts {
  const promUrl = env.PROMETHEUS_URL ?? 'http://localhost:9090';
  const lokiUrl = env.LOKI_URL ?? 'http://localhost:3100';
  const tempoUrl = env.TEMPO_URL ?? 'http://localhost:3200';
  const tgToken = env.TELEGRAM_ONCALL_BOT_TOKEN ?? env.TELEGRAM_BOT_TOKEN;
  const tgChat = Number(env.TELEGRAM_ONCALL_CHAT_ID ?? 0);
  const useLiveAi =
    env.EXTERNAL_APIS_MODE !== 'mock' && Boolean(env.GEMINI_API_KEY) && env.GEMINI_API_KEY !== 'mock';
  return {
    metrics: new PrometheusHttpReader(promUrl),
    logs: new LokiHttpReader(lokiUrl),
    traces: new TempoHttpReader(tempoUrl),
    git: new LocalGitReader(repoDir),
    model: useLiveAi ? new GeminiTriageModel(env.GEMINI_API_KEY!, env.GEMINI_MODEL) : undefined,
    notifier: tgToken && tgChat ? new TelegramAlertNotifier(tgToken, tgChat) : new ConsoleAlertNotifier(),
  };
}
