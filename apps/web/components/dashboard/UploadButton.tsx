'use client';
import { FileText, ImagePlus, X } from 'lucide-react';
import Image from 'next/image';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { useT } from '@/components/locale';
import { Button } from '@/components/ui/button';
import { UPLOAD_LIMITS, UploadError, uploadFile, type UploadKind } from '@/lib/upload';
import { safeHttpsUrl } from '@/lib/utils';
import type { Api } from './types';

type Props = {
  api: Api;
  kind: UploadKind;
  /** image: the public URL; file: the private storage key. */
  value: string;
  onChange: (v: string) => void;
  id: string;
};

export function UploadButton({ api, kind, value, onChange, id }: Props) {
  const { t } = useT();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const preview = kind === 'image' ? safeHttpsUrl(value) : null;

  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      const r = await uploadFile(api, kind, file);
      onChange(kind === 'image' ? (r.url ?? '') : r.key);
      toast.success(t('uploaded'));
    } catch (e) {
      toast.error(t(e instanceof UploadError ? e.key : 'uploadFailed'));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  }

  return (
    <div className="flex items-center gap-3">
      {preview && (
        <div className="relative size-16 shrink-0 overflow-hidden rounded-xl border border-border bg-subtle">
          <Image src={preview} alt="" fill unoptimized sizes="64px" className="object-cover" />
        </div>
      )}
      {kind === 'file' && value && (
        <span className="flex min-w-0 items-center gap-2 text-sm">
          <FileText className="size-5 shrink-0 text-muted" aria-hidden />
          <span className="truncate">{t('pdfAttached')}</span>
        </span>
      )}
      <input
        ref={input}
        id={id}
        type="file"
        accept={UPLOAD_LIMITS[kind].accept}
        className="sr-only"
        data-testid={`upload-${kind}`}
        onChange={(e) => void pick(e.target.files?.[0])}
      />
      <Button type="button" variant="outline" size="md" loading={busy} onClick={() => input.current?.click()}>
        <ImagePlus className="size-4" aria-hidden />
        {value ? t('replace') : kind === 'image' ? t('uploadImage') : t('uploadPdf')}
      </Button>
      {value && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t('remove')}
          onClick={() => onChange('')}
        >
          <X className="size-4" aria-hidden />
        </Button>
      )}
    </div>
  );
}
