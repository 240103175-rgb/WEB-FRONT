// Telegram HTML & Markdown evidence-packet formatters for the read-only AI On-Call Responder (#31).
import { redactPii } from './redact.ts';
import type { EvidencePacket, TriageReport } from './types.ts';

function escHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function fmtMetrics(packet: EvidencePacket): string {
  const rows = packet.metrics
    .filter((m) => m.value !== null)
    .map((m) => `• <code>${escHtml(m.name)}</code>: <b>${m.value!.toFixed(2)} ${escHtml(m.unit)}</b>`);
  return rows.length ? rows.join('\n') : '• <i>No Prometheus metrics returned</i>';
}

export function formatTelegramHtml(packet: EvidencePacket, report: TriageReport): string {
  const badge = packet.alert.status === 'resolved' ? '✅ RESOLVED' : '🚨 FIRING';
  const lines = [
    `<b>${badge} [${escHtml(report.severity.toUpperCase())}]</b> <code>${escHtml(report.alertName)}</code>`,
    `<i>Service:</i> <code>${escHtml(packet.alert.service)}</code> · <i>Runbook:</i> <code>${escHtml(report.runbook)}</code> · <i>Collected:</i> ${packet.collectionMs}ms`,
    '',
    `<b>Summary:</b> ${escHtml(redactPii(packet.alert.summary))}`,
    '',
    `<b>Suspected cause (${escHtml(report.confidence)}, ${escHtml(report.source)}, read-only):</b>`,
    escHtml(redactPii(report.suspectedCause)),
    '',
    '<b>Key metrics:</b>',
    fmtMetrics(packet),
  ];

  if (report.correlatedCommits.length) {
    lines.push(
      '',
      '<b>Recent commits / diff:</b>',
      ...report.correlatedCommits.map((c) => `• <code>${escHtml(redactPii(c))}</code>`),
    );
  }
  if (report.traceIds.length) {
    lines.push(
      '',
      `<b>Trace IDs:</b> ${report.traceIds.map((t) => `<code>${escHtml(t)}</code>`).join(', ')}`,
    );
  }
  if (report.readOnlyChecks.length) {
    lines.push(
      '',
      '<b>Read-only checks:</b>',
      ...report.readOnlyChecks.slice(0, 3).map((c) => `• ${escHtml(c)}`),
    );
  }
  if (report.humanMitigations.length) {
    lines.push(
      '',
      '<b>Suggested mitigation (human approval required):</b>',
      ...report.humanMitigations.slice(0, 2).map((m) => `• ${escHtml(m)}`),
    );
  }
  if (packet.collectionErrors.length) {
    lines.push(
      '',
      `<i>Partial telemetry warnings (${packet.collectionErrors.length}):</i> ${escHtml(packet.collectionErrors[0]!.slice(0, 140))}`,
    );
  }
  return lines.join('\n').slice(0, 4000);
}

export function formatEvidenceMarkdown(packet: EvidencePacket, report: TriageReport): string {
  const metricRows = packet.metrics
    .map((m) => `| \`${m.name}\` | ${m.value === null ? 'n/a' : `${m.value.toFixed(2)} ${m.unit}`} |`)
    .join('\n');
  const logLines = packet.errorLogs.length
    ? packet.errorLogs
        .slice(0, 8)
        .map(
          (l) =>
            `- \`${l.timestamp}\` [${l.service}]${l.traceId ? ` trace=\`${l.traceId}\`` : ''} ${l.message}`,
        )
        .join('\n')
    : '- *(none captured)*';
  const commits = packet.recentCommits.length
    ? packet.recentCommits
        .map((c) => `- \`${c.sha}\` ${c.subject} (${c.date}) — files: ${c.files.slice(0, 5).join(', ')}`)
        .join('\n')
    : '- *(none)*';

  return `# On-Call Evidence Packet — ${report.alertName}

- **Status:** ${packet.alert.status} · **Severity:** ${report.severity} · **Service:** \`${packet.alert.service}\`
- **Collected:** ${packet.collectedAt} (${packet.collectionMs} ms) · **Runbook:** \`${report.runbook}\`
- **Mode:** Strictly read-only triage (${report.source}, confidence: ${report.confidence})

## Suspected Cause
${redactPii(report.suspectedCause)}

## Metrics Snapshot
| Metric | Value |
| --- | --- |
${metricRows}

## Correlated Trace IDs
${report.traceIds.length ? report.traceIds.map((t) => `- \`${t}\``).join('\n') : '- *(none)*'}

## Recent Error Logs (PII redacted)
${logLines}

## Recent Commits & Diff
${commits}

\`\`\`
${packet.recentDiffStat || '(no diff stat)'}
\`\`\`

## Read-Only Verification Steps
${report.readOnlyChecks.map((c) => `- ${c}`).join('\n')}

## Suggested Mitigations (Human Approval Only)
${report.humanMitigations.map((m) => `- ${m}`).join('\n')}
`;
}
