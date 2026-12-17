'use client';
import { Inbox, MessageCircle } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { useT } from '@/components/locale';
import { Button, buttonVariants } from '@/components/ui/button';
import { Badge, Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { newIdempotencyKey } from '@/lib/api';
import { formatMoney, formatSlot, type MsgKey } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { waLink } from '@/lib/whatsapp';
import type { Api, Order } from './types';

/** The 7 backend states shown as the 4 the seller thinks in. Logic stays in the API state machine. */
type Group = 'new' | 'paid' | 'done' | 'cancelled';
function groupOf(status: string): Group {
  if (status === 'paid') return 'paid';
  if (status === 'fulfilled') return 'done';
  if (status === 'pending' || status === 'awaiting_confirmation') return 'new';
  return 'cancelled';
}
const GROUP_STYLE: Record<Group, string> = {
  new: 'bg-amber-100 text-amber-900',
  paid: 'bg-emerald-100 text-emerald-900',
  done: 'bg-subtle text-fg',
  cancelled: 'bg-red-50 text-red-800',
};
type Action = 'confirm_payment' | 'fulfill' | 'cancel';

function actionsFor(o: Order): Action[] {
  const g = groupOf(o.status);
  if (g === 'new') return o.payment_method === 'kaspi' ? ['confirm_payment', 'cancel'] : ['cancel'];
  if (g === 'paid') return ['fulfill'];
  return [];
}
const ACTION_LABEL: Record<Action, MsgKey> = {
  confirm_payment: 'confirmPayment',
  fulfill: 'markDone',
  cancel: 'cancelOrder',
};

function buyerMessage(template: string, o: Order): string {
  return template
    .replace('{name}', o.buyer_name ?? '')
    .replace('{product}', o.product_title ?? '')
    .replace('{ref}', o.reference ?? '');
}

function OrderCard({ o, onAction }: { o: Order; onAction: (a: Action) => Promise<void> }) {
  const { t, locale } = useT();
  const [busy, setBusy] = useState<Action | null>(null);
  const g = groupOf(o.status);
  const awaiting = o.status === 'awaiting_confirmation';
  return (
    <Card className="flex flex-col gap-3 p-4" data-testid="order-row">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-semibold">{o.product_title}</p>
          <p className="tabular text-sm text-muted">
            {o.reference} · {new Date(o.created_at).toLocaleDateString(locale === 'kk' ? 'kk-KZ' : 'ru-RU')}
          </p>
        </div>
        <span className="tabular shrink-0 text-lg font-bold">{formatMoney(o.total)}</span>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className={cn('rounded-full px-2.5 py-1 text-xs font-semibold', GROUP_STYLE[g])}>
          {t(`ost_${g}` as MsgKey)}
        </span>
        {awaiting && <Badge>{t('status_awaiting_confirmation')}</Badge>}
        <Badge>{o.payment_method === 'kaspi' ? 'Kaspi' : t('payCard')}</Badge>
        {o.utm_source && <Badge>{o.utm_source}</Badge>}
      </div>
      <div className="text-sm">
        <span className="font-medium">{o.buyer_name}</span>{' '}
        <span className="tabular text-muted">{o.buyer_phone_masked}</span>
        {o.slot_start && <span className="tabular block text-muted">{formatSlot(o.slot_start, locale)}</span>}
      </div>
      {o.buyer_phone && (
        <a
          href={waLink(o.buyer_phone, buyerMessage(t('buyerMsg'), o))}
          target="_blank"
          rel="noopener noreferrer"
          data-testid="order-whatsapp"
          className={cn(buttonVariants({ variant: 'outline', size: 'md' }), 'self-start')}
        >
          <MessageCircle className="size-4" aria-hidden />
          {t('writeWhatsApp')}
        </a>
      )}
      {actionsFor(o).length > 0 && (
        <div className="flex flex-wrap gap-2">
          {actionsFor(o).map((a) => (
            <Button
              key={a}
              size="md"
              variant={a === 'cancel' ? 'outline' : 'primary'}
              loading={busy === a}
              disabled={busy !== null}
              onClick={async () => {
                setBusy(a);
                await onAction(a);
                setBusy(null);
              }}
            >
              {t(ACTION_LABEL[a])}
            </Button>
          ))}
        </div>
      )}
    </Card>
  );
}

const FILTERS: (Group | 'all')[] = ['all', 'new', 'paid', 'done', 'cancelled'];

export function OrdersTab({
  api,
  orders,
  setOrders,
}: {
  api: Api;
  orders: Order[];
  setOrders: (fn: (o: Order[] | null) => Order[] | null) => void;
}) {
  const { t } = useT();
  const [filter, setFilter] = useState<Group | 'all'>('all');
  const shown = filter === 'all' ? orders : orders.filter((o) => groupOf(o.status) === filter);

  async function act(o: Order, action: Action) {
    const res = await api.POST('/me/orders/{orderId}/transition', {
      params: { path: { orderId: o.id }, header: { 'Idempotency-Key': newIdempotencyKey() } },
      body: { action },
    });
    if (!res.data) return void toast.error(t('error'));
    const updated = res.data;
    setOrders(
      (os) =>
        os?.map((x) =>
          x.id === updated.id ? { ...x, ...updated, slot_start: updated.slot_start ?? x.slot_start } : x,
        ) ?? null,
    );
    toast.success(t('saved'));
  }

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold">{t('tabOrders')}</h2>
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="tablist">
        {FILTERS.map((f) => {
          const n = f === 'all' ? orders.length : orders.filter((o) => groupOf(o.status) === f).length;
          return (
            <button
              key={f}
              role="tab"
              aria-selected={filter === f}
              onClick={() => setFilter(f)}
              className={cn(
                'min-h-10 shrink-0 rounded-full border px-4 text-sm font-semibold transition-colors',
                filter === f
                  ? 'border-fg bg-fg text-bg'
                  : 'border-border bg-surface text-muted hover:text-fg',
              )}
            >
              {f === 'all' ? t('filterAll') : t(`ost_${f}` as MsgKey)}{' '}
              <span className="tabular opacity-70">{n}</span>
            </button>
          );
        })}
      </div>
      {shown.length === 0 ? (
        <EmptyState icon={Inbox} title={t('ordersEmptyTitle')} text={t('ordersEmptyText')} />
      ) : (
        shown.map((o) => <OrderCard key={o.id} o={o} onAction={(a) => act(o, a)} />)
      )}
    </section>
  );
}
