// Webhook HTTP server for Alertmanager & Grafana SLO alerts (#31).
// Timing-safe shared secret verification + fingerprint cooldown deduplication.
import { timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { analyzeIncident } from './analyzer.ts';
import { collectEvidence } from './collector.ts';
import { formatTelegramHtml } from './formatter.ts';
import { AlertWebhookSchema, type EvidencePacket, type OnCallPorts, type TriageReport } from './types.ts';

export interface OnCallServerOptions {
  secret: string;
  ports: OnCallPorts;
  cooldownMs?: number;
  now?: () => number;
}

export interface HandleAlertResult {
  deduplicated: boolean;
  packet?: EvidencePacket;
  report?: TriageReport;
  html?: string;
}

function safeEq(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

function verifySecret(req: IncomingMessage, expected: string): boolean {
  const header = req.headers['x-oncall-secret'];
  if (typeof header === 'string' && safeEq(header, expected)) return true;
  const auth = req.headers.authorization;
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
    return safeEq(auth.slice(7).trim(), expected);
  }
  return false;
}

async function readBody(req: IncomingMessage, maxBytes = 512 * 1024): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string);
    size += buf.length;
    if (size > maxBytes) throw new Error('payload too large');
    chunks.push(buf);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

export function createOnCallHandler(opts: OnCallServerOptions) {
  const cooldownMs = opts.cooldownMs ?? 5 * 60_000;
  const now = opts.now ?? (() => Date.now());
  const seen = new Map<string, number>();

  async function processPayload(raw: unknown): Promise<HandleAlertResult> {
    const parsed = AlertWebhookSchema.parse(raw);
    const packet = await collectEvidence(parsed, opts.ports);
    const key = `${packet.alert.fingerprint}:${packet.alert.status}`;
    const prev = seen.get(key);
    const ts = now();
    if (prev !== undefined && ts - prev < cooldownMs) {
      return { deduplicated: true, packet };
    }
    seen.set(key, ts);
    const report = await analyzeIncident(packet, opts.ports.model);
    const html = formatTelegramHtml(packet, report);
    await opts.ports.notifier.sendHtml(html, packet, report);
    return { deduplicated: false, packet, report, html };
  }

  return { processPayload };
}

export function createOnCallServer(opts: OnCallServerOptions): Server {
  const handler = createOnCallHandler(opts);
  return createServer(async (req, res) => {
    const url = req.url?.split('?')[0] ?? '/';
    if (req.method === 'GET' && url === '/healthz') {
      return sendJson(res, 200, { ok: true, mode: 'read-only' });
    }
    if (req.method !== 'POST' || (url !== '/webhook/alertmanager' && url !== '/webhook/grafana')) {
      return sendJson(res, 404, { error: 'not found' });
    }
    if (!verifySecret(req, opts.secret)) {
      return sendJson(res, 401, { error: 'unauthorized' });
    }
    try {
      const raw = JSON.parse(await readBody(req)) as unknown;
      const result = await handler.processPayload(raw);
      return sendJson(res, 200, {
        ok: true,
        deduplicated: result.deduplicated,
        alert: result.packet?.alert.name,
        collectionMs: result.packet?.collectionMs,
        source: result.report?.source,
      });
    } catch (e) {
      return sendJson(res, 400, { error: e instanceof Error ? e.message : 'bad request' });
    }
  });
}
