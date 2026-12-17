'use client';
import { useMemo, useState } from 'react';
import { browserApi, newIdempotencyKey } from '@/lib/api';
import { t, type Locale } from '@/lib/i18n';
import { utmSource } from './Beacon';

export function LeadForm({
  handle,
  title,
  collect = 'email',
  locale,
}: {
  handle: string;
  title: string;
  collect?: 'email' | 'phone' | 'both';
  locale: Locale;
}) {
  const api = useMemo(() => browserApi(), []);
  const key = useMemo(() => newIdempotencyKey(), []);
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'error'>('idle');
  async function submit(form: FormData) {
    setState('busy');
    const { data } = await api.POST('/public/pages/{handle}/leads', {
      params: { path: { handle }, header: { 'Idempotency-Key': key } },
      body: {
        email: (form.get('email') as string) || null,
        phone: (form.get('phone') as string) || null,
        consent: true,
        utm_source: utmSource(),
      },
    });
    setState(data ? 'done' : 'error');
  }
  if (state === 'done') return <p className="card center">{t(locale, 'thanks')}</p>;
  return (
    <form className="card stack" style={{ marginTop: 20 }} action={submit}>
      <strong>{title}</strong>
      {collect !== 'phone' && (
        <input name="email" type="email" required placeholder="email@example.com" aria-label="email" />
      )}
      {collect !== 'email' && (
        <input name="phone" inputMode="tel" placeholder="+77…" pattern="^\+7\d{10}$" aria-label="phone" />
      )}
      <label className="row" style={{ display: 'flex' }}>
        <input type="checkbox" required style={{ width: 'auto' }} /> {t(locale, 'consent')}
      </label>
      {state === 'error' && <p className="error">{t(locale, 'error')}</p>}
      <button className="btn primary" disabled={state === 'busy'}>
        {t(locale, 'leadCta')}
      </button>
    </form>
  );
}
