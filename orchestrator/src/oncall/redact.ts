// PII and secret redaction for on-call evidence packets before LLM triage or Telegram delivery (AGENTS.md).

const PATTERNS: [RegExp, string][] = [
  [/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [redacted]'],
  [/\b(sk|pk|whsec|rk)_(live|test)_[A-Za-z0-9]+\b/g, '[redacted_stripe_key]'],
  [/\b\d{8,12}:[A-Za-z0-9_-]{20,}\b/g, '[redacted_tg_token]'],
  [/([?&](?:token|access_token|secret|key)=)[^&\s"']+/gi, '$1[redacted]'],
  [/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[redacted_email]'],
  [/\+7[\s-]?\(?\d{3}\)?[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}\b/g, '+7***[redacted]'],
  [/\b8[\s-]?\(?\d{3}\)?[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}\b/g, '8***[redacted]'],
];

export function redactPii(text: string): string {
  let out = text;
  for (const [re, replacement] of PATTERNS) {
    out = out.replace(re, replacement);
  }
  return out;
}

export function extractTraceIds(texts: string[], max = 5): string[] {
  const seen = new Set<string>();
  const re = /\b[0-9a-f]{32}\b/gi;
  for (const t of texts) {
    for (const m of t.matchAll(re)) {
      const id = m[0].toLowerCase();
      if (!/^0+$/.test(id)) seen.add(id);
      if (seen.size >= max) return [...seen];
    }
  }
  return [...seen];
}
