import { createApiClient, type PublicPage } from '@silteme/api-client';

/** Browser-side API base (public). */
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
/** Server-side API base (in-cluster service DNS in k8s, avoids hairpin through the ingress). */
const SERVER_API_URL = process.env.API_INTERNAL_URL ?? API_URL;

export const browserApi = () =>
  createApiClient(`${API_URL}/v1`, () =>
    typeof window === 'undefined' ? null : localStorage.getItem('silteme_token'),
  );

/** ISR fetch: cached by Next for 60 s, invalidated on demand via revalidateTag(`page:${handle}`). */
export async function fetchPublicPage(handle: string, traceparent?: string): Promise<PublicPage | null> {
  const res = await fetch(`${SERVER_API_URL}/v1/public/pages/${encodeURIComponent(handle)}`, {
    headers: traceparent ? { traceparent } : undefined,
    next: { revalidate: 60, tags: [`page:${handle}`] },
  });
  if (res.status === 404 || res.status === 422) return null;
  if (!res.ok) throw new Error(`api ${res.status}`);
  return (await res.json()) as PublicPage;
}

export function newIdempotencyKey(): string {
  return crypto.randomUUID();
}
