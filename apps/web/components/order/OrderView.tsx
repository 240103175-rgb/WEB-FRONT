'use client';
// Buyer's order page. Kaspi: open Kaspi → put the code in the comment → "I paid" + WhatsApp receipt.
// "I paid" only moves the order to awaiting_confirmation; `paid` is set by the seller (invariant I1).
import { ArrowLeft, CheckCircle2, Clock, Copy, Download, XCircle } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { WhatsAppIcon } from '@/components/storefront/BrandIcons';
import { useT } from '@/components/locale';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, Skeleton } from '@/components/ui/card';
import { browserApi } from '@/lib/api';
import { copyText } from '@/lib/clipboard';
import { errorKey } from '@/lib/errors';
import { formatMoney, formatSlot, type MsgKey } from '@/lib/i18n';
import { loadOrderContext, type OrderContext } from '@/lib/orderContext';
import { formatPhone } from '@/lib/phone';
import { cn, safeHttpsUrl } from '@/lib/utils';
import { receiptMessage, waLink } from '@/lib/whatsapp';

type Status = { status: string; download_url?: string | null; booking?: { start?: string } | null };

const TONE: Record<string, { icon: typeof Clock; cls: string }> = {
  pending: { icon: Clock, cls: 'text-muted' },
  awaiting_confirmation: { icon: Clock, cls: 'text-fg' },
  paid: { icon: CheckCircle2, cls: 'text-success' },
  fulfilled: { icon: CheckCircle2, cls: 'text-success' },
  cancelled: { icon: XCircle, cls: 'text-danger' },
  expired: { icon: XCircle, cls: 'text-danger' },
  failed: { icon: XCircle, cls: 'text-danger' },
};

function CopyRow({ label, value, testId }: { label: string; value: string; testId?: string }) {
  const { t } = useT();
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl bg-subtle px-4 py-2">
      <div className="min-w-0">
        <p className="text-xs text-muted">{label}</p>
        <p className="tabular break-all text-lg font-bold" data-testid={testId}>
          {value}
        </p>
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={async () => ((await copyText(value)) ? toast.success(t('copied')) : toast.error(t('error')))}
      >
        <Copy className="size-4" aria-hidden />
        {t('copy')}
      </Button>
    </div>
  );
}

function Step({ n, title, children }: { n: number; title: string; children?: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-fg text-sm font-bold text-bg">
        {n}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2 pt-0.5">
        <p className="font-medium leading-snug">{title}</p>
        {children}
      </div>
    </li>
  );
}

function ReceiptButton({ ctx, busy, onPaid }: { ctx: OrderContext; busy: boolean; onPaid: () => void }) {
  const { t, locale } = useT();
  if (!ctx.seller_whatsapp)
    return (
      <Button block loading={busy} onClick={onPaid}>
        {t('iPaid')}
      </Button>
    );
  const href = waLink(
    ctx.seller_whatsapp,
    receiptMessage(locale, {
      product: ctx.product_title ?? '',
      amount: ctx.amount ? formatMoney(ctx.amount) : '',
      reference: ctx.reference ?? '',
    }),
  );
  // A real link (not window.open after await) so in-app browsers hand off to WhatsApp reliably.
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={onPaid}
      className={cn(buttonVariants({ block: true }), 'py-3 text-center leading-snug')}
    >
      <WhatsAppIcon className="size-5 shrink-0" />
      {t('iPaidWa')}
    </a>
  );
}

function KaspiSteps({ ctx, busy, onPaid }: { ctx: OrderContext; busy: boolean; onPaid: () => void }) {
  const { t } = useT();
  const payLink = safeHttpsUrl(ctx.kaspi?.pay_link);
  const qr = safeHttpsUrl(ctx.kaspi?.qr_image_url);
  return (
    <Card className="flex flex-col gap-5 p-5">
      <h2 className="text-lg font-semibold">{t('kaspiTitle')}</h2>
      {ctx.amount && <CopyRow label={t('amount')} value={formatMoney(ctx.amount)} />}
      <ol className="flex flex-col gap-5">
        <Step n={1} title={t('kaspiStep1')}>
          {ctx.kaspi?.recipient_name && (
            <p className="text-sm text-muted">
              {t('recipient')}: <span className="font-medium text-fg">{ctx.kaspi.recipient_name}</span>
            </p>
          )}
          {ctx.kaspi?.gold_phone && (
            <CopyRow
              label={t('kaspiGoldCopy')}
              value={formatPhone(ctx.kaspi.gold_phone)}
              testId="kaspi-gold"
            />
          )}
          {payLink && (
            <a
              href={payLink}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(
                buttonVariants({ variant: 'outline', block: true }),
                'border-[#f14635] text-[#f14635]',
              )}
            >
              {t('openKaspi')}
            </a>
          )}
          {qr && (
            <div className="hidden flex-col items-start gap-2 md:flex">
              <span className="text-sm text-muted">{t('scanQr')}</span>
              <div className="relative size-40 overflow-hidden rounded-xl border border-border bg-white">
                <Image src={qr} alt="Kaspi QR" fill unoptimized className="object-contain p-2" />
              </div>
            </div>
          )}
        </Step>
        <Step n={2} title={t('kaspiStep2')}>
          {ctx.reference && <CopyRow label={t('orderNo')} value={ctx.reference} testId="reference" />}
        </Step>
        <Step n={3} title={t('kaspiStep3')}>
          <ReceiptButton ctx={ctx} busy={busy} onPaid={onPaid} />
        </Step>
      </ol>
    </Card>
  );
}

function OrderHeader({ status, ctx }: { status: string; ctx: OrderContext | null }) {
  const { t } = useT();
  const tone = TONE[status] ?? TONE.pending!;
  return (
    <div className="flex items-start gap-3">
      <tone.icon className={cn('mt-1 size-6 shrink-0', tone.cls)} aria-hidden />
      <div className="space-y-1">
        <h1 className="text-2xl font-bold leading-tight" data-testid="order-status">
          {t(`status_${status}` as MsgKey)}
        </h1>
        <p className="text-sm text-muted">
          {ctx?.product_title}
          {ctx?.reference && ` · ${ctx.reference}`}
        </p>
      </div>
    </div>
  );
}

function useOrder(orderId: string) {
  const api = useMemo(() => browserApi(), []);
  const [token, setToken] = useState<string | null>(null);
  const [st, setSt] = useState<Status | null | 'missing'>(null);
  const load = useCallback(
    async (tok: string) => {
      const res = await api
        .GET('/public/orders/{orderId}', { params: { path: { orderId }, query: { token: tok } } })
        .catch(() => null);
      if (res?.data) setSt(res.data);
      else if (res?.response.status === 404 || res?.response.status === 403) setSt('missing');
    },
    [api, orderId],
  );
  useEffect(() => {
    const tok = new URLSearchParams(location.search).get('t');
    setToken(tok);
    if (!tok) return setSt('missing');
    void load(tok);
    const timer = setInterval(() => void load(tok), 5000); // seller confirms in Telegram → page updates
    return () => clearInterval(timer);
  }, [load]);
  return { api, token, st, setSt };
}

export function OrderView({ orderId }: { orderId: string }) {
  const { t, locale } = useT();
  const { api, token, st, setSt } = useOrder(orderId);
  const [ctx, setCtx] = useState<OrderContext | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => setCtx(loadOrderContext(orderId)), [orderId]);

  async function markPaid() {
    if (!token || busy) return;
    setBusy(true);
    const res = await api
      .POST('/public/orders/{orderId}/mark-paid', { params: { path: { orderId }, query: { token } } })
      .catch(() => null);
    setBusy(false);
    if (res?.data) setSt(res.data);
    else toast.error(t(errorKey(res?.response.status)));
  }

  if (st === null)
    return (
      <div className="flex flex-col gap-4" aria-busy>
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-72 rounded-card" />
      </div>
    );
  if (st === 'missing') return <p className="py-10 text-center text-muted">{t('orderNotFound')}</p>;

  const download = safeHttpsUrl(st.download_url);
  return (
    <div className="flex flex-col gap-5">
      <OrderHeader status={st.status} ctx={ctx} />
      {st.booking?.start && (
        <Card className="flex items-center justify-between p-4">
          <span className="text-sm text-muted">{t('bookingAt')}</span>
          <span className="tabular font-semibold">{formatSlot(st.booking.start, locale)}</span>
        </Card>
      )}
      {ctx?.reference && st.status === 'pending' && (
        <KaspiSteps ctx={ctx} busy={busy} onPaid={() => void markPaid()} />
      )}
      {st.status === 'awaiting_confirmation' && (
        <Card className="p-4 text-sm text-muted">{t('iPaidNote')}</Card>
      )}
      {download && (
        <a href={download} className={buttonVariants({ block: true })}>
          <Download className="size-5" aria-hidden />
          {t('download')}
        </a>
      )}
      {ctx?.handle && (
        <Link href={`/@${ctx.handle}`} className={buttonVariants({ variant: 'ghost', block: true })}>
          <ArrowLeft className="size-4" aria-hidden />
          {t('backToShop')}
        </Link>
      )}
    </div>
  );
}
