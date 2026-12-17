'use client';
// Creator dashboard: profile + publish, links, products, orders (confirm Kaspi / ship), analytics, AI draft.
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { components } from '@silteme/api-client';
import { browserApi, newIdempotencyKey } from '@/lib/api';
import { formatMoney, t } from '@/lib/i18n';

type S = components['schemas'];
const L = 'kk' as const;
const day = (offset = 0) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

export function Dashboard() {
  const api = useMemo(() => browserApi(), []);
  const [page, setPage] = useState<S['Page'] | null>(null);
  const [links, setLinks] = useState<S['Link'][]>([]);
  const [products, setProducts] = useState<S['Product'][]>([]);
  const [orders, setOrders] = useState<S['Order'][]>([]);
  const [stats, setStats] = useState<S['AnalyticsSummary'] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const p = await api.GET('/me/page');
    if (p.response.status === 401) {
      location.href = '/login';
      return;
    }
    setPage(p.data ?? null);
    const [l, pr, o, a] = await Promise.all([
      api.GET('/me/links'),
      api.GET('/me/products'),
      api.GET('/me/orders', { params: { query: { limit: 20 } } }),
      api.GET('/me/analytics/summary', { params: { query: { from: day(-6), to: day() } } }),
    ]);
    setLinks(l.data ?? []);
    setProducts(pr.data ?? []);
    setOrders(o.data?.items ?? []);
    setStats(a.data ?? null);
  }, [api]);

  useEffect(() => void reload(), [reload]);

  async function savePage(f: FormData) {
    const { error } = await api.PATCH('/me/page', {
      body: {
        handle: String(f.get('handle')),
        title: String(f.get('title')),
        bio: String(f.get('bio')),
        published: f.get('published') === 'on',
        kaspi: {
          enabled: Boolean(f.get('kaspi_link')),
          pay_link: (f.get('kaspi_link') as string) || null,
          recipient_name: (f.get('kaspi_name') as string) || null,
        },
        contacts: { whatsapp_phone: (f.get('wa') as string) || null },
      },
    });
    setMsg(error ? ((error as { detail?: string }).detail ?? t(L, 'error')) : '✅');
    await reload();
  }

  async function aiDraft(f: FormData) {
    const { data } = await api.POST('/me/ai/page-draft', {
      body: { source_text: String(f.get('source')), languages: ['kk', 'ru'] },
    });
    if (!data) return setMsg(t(L, 'aiUnavailable'));
    setPage((p) => (p ? { ...p, bio: data.bio.kk ?? data.bio.ru ?? p.bio } : p));
    setMsg(`AI ✅ (${data.model})`);
  }

  async function addLink(f: FormData) {
    await api.POST('/me/links', {
      body: { title: String(f.get('title')), url: String(f.get('url')), enabled: true },
    });
    await reload();
  }

  async function addProduct(f: FormData) {
    const type = f.get('type') as 'physical' | 'digital' | 'consultation';
    const { error } = await api.POST('/me/products', {
      body: {
        type,
        title: String(f.get('title')),
        price: { amount_minor: Math.round(Number(f.get('price')) * 100), currency: 'KZT' },
        payment_methods: ['kaspi', 'stripe'],
        duration_minutes: type === 'consultation' ? 60 : null,
        active: true,
      },
    });
    if (error) setMsg(t(L, 'error'));
    await reload();
  }

  async function act(orderId: string, action: 'confirm_payment' | 'fulfill' | 'cancel') {
    await api.POST('/me/orders/{orderId}/transition', {
      params: { path: { orderId }, header: { 'Idempotency-Key': newIdempotencyKey() } },
      body: { action },
    });
    await reload();
  }

  if (!page) return <p className="muted">…</p>;
  return (
    <div className="stack" style={{ gap: 24 }}>
      <header className="row" style={{ justifyContent: 'space-between' }}>
        <h1>{t(L, 'dashboard')}</h1>
        <a className="btn small" href={`/@${page.handle}`} target="_blank" rel="noopener">
          silteme.kz/@{page.handle}
        </a>
      </header>
      {msg && <p role="status">{msg}</p>}
      <div className="grid3">
        <ProfileForm page={page} onSave={savePage} />
        <form className="card stack" action={aiDraft}>
          <strong>{t(L, 'aiDraft')}</strong>
          <textarea
            name="source"
            rows={6}
            minLength={10}
            placeholder="Instagram bio + 2-3 тауар сипаттамасы, бағамен…"
          />
          <button className="btn">{t(L, 'aiDraft')}</button>
        </form>
        <StatsCard stats={stats} />
      </div>
      <div className="grid3">
        <section className="card stack">
          <strong>Links</strong>
          {links.map((l) => (
            <div key={l.id} className="row" style={{ justifyContent: 'space-between' }}>
              <span>{l.title}</span>
              <button
                className="btn small"
                onClick={async () => {
                  await api.DELETE('/me/links/{linkId}', { params: { path: { linkId: l.id } } });
                  await reload();
                }}
              >
                ✕
              </button>
            </div>
          ))}
          <form className="stack" action={addLink}>
            <input name="title" placeholder="Title" required />
            <input name="url" type="url" placeholder="https://" required />
            <button className="btn">{t(L, 'addLink')}</button>
          </form>
        </section>
        <section className="card stack">
          <strong>Products</strong>
          {products.map((p) => (
            <span key={p.id}>
              {p.title} — {formatMoney(p.price)}
            </span>
          ))}
          <form className="stack" action={addProduct}>
            <select name="type" defaultValue="physical">
              <option value="physical">Тауар · Товар</option>
              <option value="digital">Цифрлық · Цифровой</option>
              <option value="consultation">Консультация</option>
            </select>
            <input name="title" placeholder="Title" required />
            <input name="price" type="number" min={0} step="1" placeholder="₸" required />
            <button className="btn">{t(L, 'addProduct')}</button>
          </form>
        </section>
      </div>
      <section className="card stack">
        <strong>{t(L, 'orders')}</strong>
        <table>
          <tbody>
            {orders.map((o) => (
              <OrderRow key={o.id} o={o} act={act} />
            ))}
          </tbody>
        </table>
      </section>
      <button
        className="btn small"
        onClick={() => {
          localStorage.removeItem('silteme_token');
          location.href = '/';
        }}
      >
        {t(L, 'logout')}
      </button>
    </div>
  );
}

function ProfileForm({ page, onSave }: { page: S['Page']; onSave: (f: FormData) => Promise<void> }) {
  return (
    <form className="card stack" action={onSave}>
      <strong>Профиль</strong>
      <label>
        Handle
        <input name="handle" defaultValue={page.handle} pattern="^[a-z0-9_.]{3,30}$" />
      </label>
      <label>
        Title
        <input name="title" defaultValue={page.title ?? ''} maxLength={60} />
      </label>
      <label>
        Bio
        <textarea name="bio" key={page.bio} defaultValue={page.bio ?? ''} maxLength={300} rows={3} />
      </label>
      <label>
        Kaspi pay link
        <input name="kaspi_link" type="url" defaultValue={page.kaspi?.pay_link ?? ''} />
      </label>
      <label>
        Kaspi алушы · получатель
        <input name="kaspi_name" defaultValue={page.kaspi?.recipient_name ?? ''} />
      </label>
      <label>
        WhatsApp
        <input name="wa" defaultValue={page.contacts?.whatsapp_phone ?? ''} placeholder="+77…" />
      </label>
      <label className="row" style={{ display: 'flex' }}>
        <input name="published" type="checkbox" defaultChecked={page.published} style={{ width: 'auto' }} />{' '}
        {t(L, 'publish')}
      </label>
      <button className="btn primary">{t(L, 'save')}</button>
    </form>
  );
}

function StatsCard({ stats }: { stats: S['AnalyticsSummary'] | null }) {
  return (
    <section className="card stack">
      <strong>{t(L, 'analytics')} · 7 күн</strong>
      <span>
        {t(L, 'views')}: {stats?.views ?? 0} · {t(L, 'clicks')}: {stats?.clicks ?? 0} · {t(L, 'orders')}:{' '}
        {stats?.orders ?? 0}
      </span>
      <span className="price">{stats ? formatMoney(stats.revenue) : '—'}</span>
      <table>
        <tbody>
          {stats?.by_source.map((s) => (
            <tr key={s.source}>
              <td>{s.source}</td>
              <td>{s.views}</td>
              <td>{s.clicks}</td>
              <td>{s.orders}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function OrderRow({
  o,
  act,
}: {
  o: S['Order'];
  act: (id: string, a: 'confirm_payment' | 'fulfill') => void;
}) {
  const awaitingKaspi =
    o.payment_method === 'kaspi' && ['pending', 'awaiting_confirmation'].includes(o.status);
  return (
    <tr>
      <td>{o.reference}</td>
      <td>{o.product_title}</td>
      <td>{formatMoney(o.total)}</td>
      <td>
        {o.buyer_name} {o.buyer_phone_masked}
      </td>
      <td>{o.utm_source ?? 'direct'}</td>
      <td>{o.status}</td>
      <td>
        {awaitingKaspi && (
          <button className="btn small primary" onClick={() => act(o.id, 'confirm_payment')}>
            {t(L, 'confirmPayment')}
          </button>
        )}
        {o.status === 'paid' && (
          <button className="btn small" onClick={() => act(o.id, 'fulfill')}>
            {t(L, 'markShipped')}
          </button>
        )}
      </td>
    </tr>
  );
}
