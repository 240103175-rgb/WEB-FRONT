'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowDown, ArrowUp, Link2, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { useT } from '@/components/locale';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { formatMoney } from '@/lib/i18n';
import type { Api, Link, Stats } from './types';

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Card className="flex flex-col gap-1 p-4">
      <span className="text-sm text-muted">{label}</span>
      <span className="tabular text-2xl font-bold tracking-tight">{value}</span>
    </Card>
  );
}

function StatsBlock({ stats }: { stats: Stats | null }) {
  const { t } = useT();
  const views = stats?.views ?? 0;
  const orders = stats?.orders ?? 0;
  const conv = views ? `${((orders / views) * 100).toFixed(1)}%` : '—';
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between">
        <h2 className="text-lg font-semibold">{t('tabStore')}</h2>
        <span className="text-sm text-muted">{t('last7')}</span>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={t('views')} value={String(views)} />
        <Stat label={t('clicks')} value={String(stats?.clicks ?? 0)} />
        <Stat label={t('orders')} value={String(orders)} />
        <Stat label={t('conversion')} value={conv} />
      </div>
      <Card className="flex items-center justify-between p-4">
        <span className="text-sm text-muted">{t('revenue')}</span>
        <span className="tabular text-xl font-bold">{stats ? formatMoney(stats.revenue) : '—'}</span>
      </Card>
      {!!stats?.by_source.length && (
        <Card className="overflow-hidden">
          <p className="border-b border-border px-4 py-3 text-sm font-semibold">{t('bySource')}</p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[320px] text-sm">
              <thead className="text-left text-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">UTM</th>
                  <th className="px-2 py-2 text-right font-medium">{t('views')}</th>
                  <th className="px-2 py-2 text-right font-medium">{t('clicks')}</th>
                  <th className="px-3 py-2 text-right font-medium">{t('orders')}</th>
                </tr>
              </thead>
              <tbody className="tabular">
                {stats.by_source.map((s) => (
                  <tr key={s.source} className="border-t border-border">
                    <td className="max-w-[120px] truncate px-3 py-2.5 font-medium">{s.source}</td>
                    <td className="px-2 py-2.5 text-right">{s.views}</td>
                    <td className="px-2 py-2.5 text-right">{s.clicks}</td>
                    <td className="px-3 py-2.5 text-right">{s.orders}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </section>
  );
}

const linkSchema = z.object({
  title: z.string().trim().min(1).max(80),
  url: z.string().trim().url().startsWith('https://'),
});

function LinksBlock({
  api,
  links,
  setLinks,
}: {
  api: Api;
  links: Link[];
  setLinks: (fn: (l: Link[]) => Link[]) => void;
}) {
  const { t } = useT();
  const [busy, setBusy] = useState(false);
  const { register, handleSubmit, reset, formState } = useForm<z.infer<typeof linkSchema>>({
    resolver: zodResolver(linkSchema),
    defaultValues: { title: '', url: 'https://' },
  });

  const add = handleSubmit(async (v) => {
    const res = await api.POST('/me/links', { body: { ...v, enabled: true } });
    if (!res.data) return void toast.error(t('error'));
    const created = res.data;
    setLinks((l) => [...l, created]);
    reset();
  });

  async function move(i: number, dir: -1 | 1) {
    const next = [...links];
    const [item] = next.splice(i, 1);
    if (!item) return;
    next.splice(i + dir, 0, item);
    setBusy(true);
    setLinks(() => next); // optimistic
    const res = await api.PUT('/me/links/order', { body: { ids: next.map((l) => l.id) } });
    setBusy(false);
    if (!res.response.ok) {
      setLinks(() => links);
      toast.error(t('error'));
    }
  }

  async function remove(l: Link) {
    const res = await api.DELETE('/me/links/{linkId}', { params: { path: { linkId: l.id } } });
    if (res.response.ok) setLinks((ls) => ls.filter((x) => x.id !== l.id));
    else toast.error(t('error'));
  }

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold">{t('links')}</h2>
      {links.length === 0 && <EmptyState icon={Link2} title={t('links')} text={t('linksEmpty')} />}
      {links.map((l, i) => (
        <Card key={l.id} className="flex items-center gap-2 p-2 pl-4">
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">{l.title}</p>
            <p className="truncate text-sm text-muted">{l.url}</p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('moveUp')}
            disabled={busy || i === 0}
            onClick={() => move(i, -1)}
          >
            <ArrowUp className="size-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('moveDown')}
            disabled={busy || i === links.length - 1}
            onClick={() => move(i, 1)}
          >
            <ArrowDown className="size-4" />
          </Button>
          <Button variant="ghost" size="icon" aria-label={t('remove')} onClick={() => remove(l)}>
            <Trash2 className="size-4" />
          </Button>
        </Card>
      ))}
      <Card className="p-3">
        <form noValidate onSubmit={add} className="flex flex-col gap-2 sm:flex-row">
          <Input
            placeholder={t('linkTitle')}
            aria-label={t('linkTitle')}
            aria-invalid={!!formState.errors.title}
            {...register('title')}
          />
          <Input
            type="url"
            inputMode="url"
            placeholder="https://"
            aria-label={t('linkUrl')}
            aria-invalid={!!formState.errors.url}
            {...register('url')}
          />
          <Button type="submit" size="lg" loading={formState.isSubmitting} className="shrink-0">
            <Plus className="size-4" aria-hidden />
            {t('addLink')}
          </Button>
        </form>
        {formState.errors.url && <p className="mt-2 text-sm text-danger">{t('httpsOnly')}</p>}
      </Card>
    </section>
  );
}

export function OverviewTab({
  api,
  stats,
  links,
  setLinks,
}: {
  api: Api;
  stats: Stats | null;
  links: Link[];
  setLinks: (fn: (l: Link[]) => Link[]) => void;
}) {
  return (
    <div className="flex flex-col gap-8">
      <StatsBlock stats={stats} />
      <LinksBlock api={api} links={links} setLinks={setLinks} />
    </div>
  );
}
