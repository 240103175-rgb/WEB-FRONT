'use client';
import { Sparkles } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { useT } from '@/components/locale';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Textarea } from '@/components/ui/input';
import type { Api } from './types';

/** Gemini drafts a bio from the seller's Instagram text; the seller reviews it before saving. */
export function AiDraft({ api, onBio }: { api: Api; onBio: (bio: string) => void }) {
  const { t, locale } = useT();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  async function run() {
    setBusy(true);
    const res = await api
      .POST('/me/ai/page-draft', { body: { source_text: text, languages: ['kk', 'ru'] } })
      .catch(() => null);
    setBusy(false);
    const bio = res?.data?.bio[locale] ?? res?.data?.bio.kk ?? res?.data?.bio.ru;
    if (!bio) return void toast.error(t('aiUnavailable'));
    onBio(bio.slice(0, 150));
    toast.success(t('aiDone'));
  }
  return (
    <Card className="flex flex-col gap-3 p-4 sm:p-5">
      <div className="flex items-center gap-2">
        <Sparkles className="size-4" aria-hidden />
        <h3 className="font-semibold">{t('aiDraft')}</h3>
      </div>
      <Textarea
        rows={3}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={t('aiHint')}
        aria-label={t('aiDraft')}
      />
      <Button
        type="button"
        variant="secondary"
        loading={busy}
        disabled={text.trim().length < 10}
        onClick={run}
      >
        {t('aiDraft')}
      </Button>
    </Card>
  );
}
