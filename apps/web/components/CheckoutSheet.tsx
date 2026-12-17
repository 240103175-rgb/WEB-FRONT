'use client';
import { useEffect, useMemo, useState } from 'react';
import type { PublicProduct } from '@silteme/api-client';
import { browserApi, newIdempotencyKey } from '@/lib/api';
import { formatMoney, formatSlot, t, type Locale } from '@/lib/i18n';
import { utmSource } from './Beacon';

type Props = { product: PublicProduct; locale: Locale; handle: string; onClose: () => void };

const isoDay = (d: Date) => d.toISOString().slice(0, 10);
const opt = (f: FormData, k: string) => (f.get(k) as string | null) || null;

function buyerFrom(form: FormData) {
  return {
    name: String(form.get('name') ?? ''),
    phone: String(form.get('phone') ?? '').replace(/[\s()-]/g, ''),
    email: opt(form, 'email'),
    address: opt(form, 'address'),
  };
}

export function CheckoutSheet({ product, locale, onClose }: Props) {
  const api = useMemo(() => browserApi(), []);
  // One key per opened sheet: double taps / retries never create two orders (AC-3.1).
  const idemKey = useMemo(() => newIdempotencyKey(), []);
  const methods = product.payment_methods;
  const [method, setMethod] = useState<'kaspi' | 'stripe'>(methods.includes('kaspi') ? 'kaspi' : 'stripe');
  const [slots, setSlots] = useState<{ start: string }[] | null>(null);
  const [slot, setSlot] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (product.type !== 'consultation') return;
    const now = new Date();
    void api
      .GET('/public/products/{productId}/slots', {
        params: {
          path: { productId: product.id },
          query: { from: isoDay(now), to: isoDay(new Date(now.getTime() + 13 * 86_400_000)) },
        },
      })
      .then(({ data }) => setSlots(data?.slots ?? []));
  }, [api, product.id, product.type]);

  function onFailure(err: unknown, status: number) {
    const fallback = (err as { fallback?: string[] } | undefined)?.fallback;
    if (fallback?.includes('kaspi')) setMethod('kaspi'); // AC-3.6: Stripe down → steer to Kaspi
    setError(fallback ? t(locale, 'cardDown') : ((err as { detail?: string })?.detail ?? t(locale, 'error')));
    if (status === 409 && product.type === 'consultation') setSlot(null); // slot was just taken
  }

  async function submit(form: FormData) {
    setBusy(true);
    setError(null);
    const {
      data,
      error: err,
      response,
    } = await api.POST('/public/checkout', {
      params: { header: { 'Idempotency-Key': idemKey } },
      body: {
        product_id: product.id,
        quantity: qty,
        payment_method: method,
        slot_start: slot,
        buyer: buyerFrom(form),
        utm_source: utmSource(),
      },
    });
    setBusy(false);
    if (!data) return onFailure(err, response.status);
    if (data.next_action && 'url' in data.next_action) {
      window.location.href = data.next_action.url;
      return;
    }
    sessionStorage.setItem(`order:${data.order_id}`, JSON.stringify(data.next_action));
    window.location.href = `/o/${data.order_id}?t=${encodeURIComponent(data.access_token)}&lang=${locale}`;
  }

  return (
    <div
      className="dialog"
      role="dialog"
      aria-modal="true"
      aria-label={product.title}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <form className="sheet stack" action={submit}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <strong>{product.title}</strong>
          <span className="price">
            {formatMoney({ ...product.price, amount_minor: product.price.amount_minor * qty })}
          </span>
        </div>
        {product.type === 'physical' && (
          <label>
            ×
            <input
              type="number"
              min={1}
              max={50}
              value={qty}
              onChange={(e) => setQty(Math.max(1, Number(e.target.value)))}
            />
          </label>
        )}
        {product.type === 'consultation' && (
          <fieldset className="stack" style={{ border: 0, padding: 0 }}>
            <legend className="muted">{t(locale, 'pickSlot')}</legend>
            {slots === null ? (
              <span className="muted">…</span>
            ) : slots.length === 0 ? (
              <span className="muted">{t(locale, 'noSlots')}</span>
            ) : (
              <div className="slots">
                {slots.slice(0, 24).map((s) => (
                  <button
                    type="button"
                    key={s.start}
                    className="btn small slot"
                    aria-pressed={slot === s.start}
                    onClick={() => setSlot(s.start)}
                  >
                    {formatSlot(s.start, locale)}
                  </button>
                ))}
              </div>
            )}
          </fieldset>
        )}
        <label>
          {t(locale, 'name')}
          <input name="name" required maxLength={80} autoComplete="name" />
        </label>
        <label>
          {t(locale, 'phone')}
          <input
            name="phone"
            required
            inputMode="tel"
            pattern="^\+7[\d\s()-]{10,16}$"
            defaultValue="+7"
            autoComplete="tel"
          />
        </label>
        <label>
          {t(locale, 'email')}
          <input name="email" type="email" autoComplete="email" />
        </label>
        {product.type === 'physical' && (
          <label>
            {t(locale, 'address')}
            <input name="address" maxLength={300} autoComplete="street-address" />
          </label>
        )}
        <div className="row" role="radiogroup">
          {methods.includes('kaspi') && (
            <button
              type="button"
              className={`btn small${method === 'kaspi' ? ' primary' : ''}`}
              onClick={() => setMethod('kaspi')}
            >
              {t(locale, 'payKaspi')}
            </button>
          )}
          {methods.includes('stripe') && (
            <button
              type="button"
              className={`btn small${method === 'stripe' ? ' primary' : ''}`}
              onClick={() => setMethod('stripe')}
            >
              {t(locale, 'payCard')}
            </button>
          )}
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button
          className="btn primary"
          type="submit"
          disabled={busy || (product.type === 'consultation' && !slot)}
        >
          {t(locale, 'submitOrder')}
        </button>
        <button className="btn" type="button" onClick={onClose}>
          {t(locale, 'cancel')}
        </button>
      </form>
    </div>
  );
}
