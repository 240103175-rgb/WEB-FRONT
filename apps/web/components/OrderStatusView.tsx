'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { browserApi } from '@/lib/api';
import { formatMoney, formatSlot, pickLocale, t, type MsgKey } from '@/lib/i18n';

type Kaspi = {
  kaspi?: { pay_link?: string | null; qr_image_url?: string | null; recipient_name?: string | null };
  amount?: { amount_minor: number; currency: string };
  reference?: string;
};
type Status = { status: string; download_url?: string | null; booking?: { start?: string } | null };

export function OrderStatusView({ orderId }: { orderId: string }) {
  const api = useMemo(() => browserApi(), []);
  const [token, setToken] = useState<string | null>(null);
  const [locale, setLocale] = useState(pickLocale(null));
  const [st, setSt] = useState<Status | null>(null);
  const [kaspi, setKaspi] = useState<Kaspi | null>(null);

  const load = useCallback(
    async (tok: string) => {
      const { data } = await api.GET('/public/orders/{orderId}', {
        params: { path: { orderId }, query: { token: tok } },
      });
      if (data) setSt(data);
    },
    [api, orderId],
  );

  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const tok = q.get('t');
    setLocale(pickLocale(q.get('lang')));
    setToken(tok);
    const saved = sessionStorage.getItem(`order:${orderId}`);
    if (saved) setKaspi(JSON.parse(saved) as Kaspi);
    if (!tok) return;
    void load(tok);
    const timer = setInterval(() => void load(tok), 5000); // seller confirms in Telegram → page updates
    return () => clearInterval(timer);
  }, [orderId, load]);

  async function markPaid() {
    if (!token) return;
    const { data } = await api.POST('/public/orders/{orderId}/mark-paid', {
      params: { path: { orderId }, query: { token } },
    });
    if (data) setSt(data);
  }

  if (!st) return <p className="muted center">…</p>;
  const showKaspi = kaspi?.reference && st.status === 'pending';
  return (
    <div className="stack">
      <h1 data-testid="order-status">{t(locale, `status_${st.status}` as MsgKey)}</h1>
      {st.booking?.start && <p>{formatSlot(st.booking.start, locale)} (Asia/Almaty)</p>}
      {showKaspi && (
        <section className="card stack">
          <strong>{t(locale, 'kaspiTitle')}</strong>
          {kaspi.amount && <span className="price">{formatMoney(kaspi.amount)}</span>}
          <span>1. {t(locale, 'kaspiStep1')}</span>
          {kaspi.kaspi?.pay_link && (
            <a className="btn" href={kaspi.kaspi.pay_link} target="_blank" rel="noopener">
              Kaspi.kz
            </a>
          )}
          {kaspi.kaspi?.qr_image_url && (
            <img src={kaspi.kaspi.qr_image_url} alt="Kaspi QR" width={200} height={200} />
          )}
          {kaspi.kaspi?.recipient_name && <span className="muted">{kaspi.kaspi.recipient_name}</span>}
          <span>2. {t(locale, 'kaspiStep2')}</span>
          <span className="code" data-testid="reference">
            {kaspi.reference}
          </span>
          <button className="btn primary" onClick={markPaid}>
            {t(locale, 'iPaid')}
          </button>
        </section>
      )}
      {st.download_url && (
        <a className="btn primary" href={st.download_url}>
          {t(locale, 'download')}
        </a>
      )}
    </div>
  );
}
