import type { Api } from '@/components/dashboard/types';
import type { MsgKey } from './i18n';

export type UploadKind = 'image' | 'file';
// Mirrors the server rules (the storage policy enforces them again; this is only for instant feedback).
export const UPLOAD_LIMITS: Record<UploadKind, { types: string[]; maxBytes: number; accept: string }> = {
  image: {
    types: ['image/jpeg', 'image/png', 'image/webp'],
    maxBytes: 5 * 1024 * 1024,
    accept: 'image/jpeg,image/png,image/webp',
  },
  file: { types: ['application/pdf'], maxBytes: 20 * 1024 * 1024, accept: 'application/pdf' },
};

export class UploadError extends Error {
  constructor(readonly key: MsgKey) {
    super(key);
  }
}

/** Client-side precheck: returns the message key for a rejected file, or null. */
export function checkUpload(kind: UploadKind, file: { type: string; size: number }): MsgKey | null {
  const rule = UPLOAD_LIMITS[kind];
  if (!rule.types.includes(file.type)) return kind === 'image' ? 'uploadBadImage' : 'uploadBadPdf';
  if (file.size > rule.maxBytes) return kind === 'image' ? 'uploadTooBigImage' : 'uploadTooBigPdf';
  return null;
}

/** Presign via the API, then POST the file straight to storage (S3 or the dev mock). */
export async function uploadFile(
  api: Api,
  kind: UploadKind,
  file: File,
): Promise<{ key: string; url: string | null }> {
  const bad = checkUpload(kind, file);
  if (bad) throw new UploadError(bad);
  const { data } = await api.POST('/me/uploads', {
    body: { kind, content_type: file.type as 'application/pdf', size: file.size },
  });
  if (!data) throw new UploadError('uploadFailed');
  const form = new FormData();
  for (const [k, v] of Object.entries(data.fields)) form.append(k, v);
  form.append('file', file); // must be last for S3
  const res = await fetch(data.url, { method: 'POST', body: form }).catch(() => null);
  if (!res?.ok) throw new UploadError('uploadFailed');
  return { key: data.key, url: data.public_url ?? null };
}
