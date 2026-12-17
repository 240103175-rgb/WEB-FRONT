import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';
import {
  extractContextFromCarrier,
  formatTraceparent,
  newSpanContext,
  parseTraceparent,
  statusClass,
} from '../../src/lib/metrics.js';
import { attachTraceCarrier, extractJobTraceCarrier } from '../../src/lib/queue.js';

const REPO = resolve(import.meta.dirname, '../../../..');

describe('OTel W3C traceparent helpers (#30)', () => {
  it('parses and formats valid W3C traceparent headers', () => {
    const raw = '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01';
    const sc = parseTraceparent(raw);
    expect(sc).not.toBeNull();
    expect(sc!.traceId).toBe('4bf92f3577b34da6a3ce929d0e0e4736');
    expect(sc!.spanId).toBe('00f067aa0ba902b7');
    expect(sc!.traceFlags).toBe(1);
    expect(formatTraceparent(sc!)).toBe(raw);
  });

  it('rejects malformed or all-zero traceparent headers', () => {
    expect(parseTraceparent(undefined)).toBeNull();
    expect(parseTraceparent('not-a-header')).toBeNull();
    expect(parseTraceparent('00-00000000000000000000000000000000-00f067aa0ba902b7-01')).toBeNull();
    expect(parseTraceparent('00-4bf92f3577b34da6a3ce929d0e0e4736-0000000000000000-01')).toBeNull();
  });

  it('mints child span contexts preserving parent traceId', () => {
    const parentId = '4bf92f3577b34da6a3ce929d0e0e4736';
    const child = newSpanContext(parentId);
    expect(child.traceId).toBe(parentId);
    expect(child.spanId).toMatch(/^[0-9a-f]{16}$/);
    expect(statusClass(204)).toBe('2xx');
    expect(statusClass(404)).toBe('4xx');
    expect(statusClass(503)).toBe('5xx');
  });

  it('round-trips traceparent carrier across queue payload helpers', () => {
    const payload = {
      orderId: '0195-test',
      _otel: { traceparent: '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01' },
    };
    const { carrier, payload: clean } = extractJobTraceCarrier(payload);
    expect(carrier.traceparent).toContain('4bf92f3577b34da6a3ce929d0e0e4736');
    expect(clean).toEqual({ orderId: '0195-test' });
    expect(extractContextFromCarrier(carrier)).toBeDefined();
    expect(attachTraceCarrier({ orderId: '1' })).toEqual({ orderId: '1' });
  });
});

describe('LGTM & OTel infra configs (#30)', () => {
  it('collector-config.yaml defines traces, metrics, logs pipelines with PII redaction', () => {
    const raw = readFileSync(resolve(REPO, 'infra/otel/collector-config.yaml'), 'utf8');
    const cfg = parseYaml(raw) as {
      processors: Record<string, unknown>;
      connectors: Record<string, unknown>;
      service: { pipelines: Record<string, { processors: string[]; exporters: string[] }> };
    };
    expect(cfg.processors['attributes/redact_pii']).toBeDefined();
    expect(cfg.connectors.spanmetrics).toBeDefined();
    expect(cfg.service.pipelines.traces?.exporters).toContain('otlp/tempo');
    expect(cfg.service.pipelines.metrics?.exporters).toContain('otlphttp/prometheus');
    expect(cfg.service.pipelines.logs?.exporters).toContain('otlphttp/loki');
  });

  it('provisions valid RED, USE, and Business/SLO Grafana dashboards', () => {
    for (const file of ['silteme-red-api.json', 'silteme-use-infra.json', 'silteme-business-slo.json']) {
      const json = JSON.parse(readFileSync(resolve(REPO, 'infra/otel/grafana/dashboards', file), 'utf8')) as {
        uid: string;
        title: string;
        panels: { title: string; targets: unknown[] }[];
      };
      expect(json.uid).toBeTruthy();
      expect(json.panels.length).toBeGreaterThanOrEqual(5);
      for (const p of json.panels) expect(p.targets.length).toBeGreaterThan(0);
    }
  });
});
