import type { MsgKey } from './i18n';

/** Map an API/network failure to a human message key (shown in a toast). */
export function errorKey(status: number | undefined, err?: unknown): MsgKey {
  if (status === undefined || status === 0) return 'networkError';
  if (status === 429) return 'tooMany';
  const fallback = (err as { fallback?: string[] } | undefined)?.fallback;
  if (fallback?.includes('kaspi')) return 'cardDown';
  return 'error';
}

/** API problem+json detail, if it is safe to show. */
export function problemDetail(err: unknown): string | undefined {
  const d = (err as { detail?: unknown } | undefined)?.detail;
  return typeof d === 'string' && d.length < 200 ? d : undefined;
}
