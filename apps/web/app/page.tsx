// Landing + fake-door pricing (validation method #2): "Reserve Pro" is a real checkout on Silteme's own page,
// so intent is measured as orders, not email signups. UTM + ref are kept for the acquisition funnel.
import Link from 'next/link';
import { RefKeeper } from '@/components/RefKeeper';

const tiers = [
  { name: 'Free', price: '0 ₸', items: ['1 бет · 1 страница', '5 тауар · товаров', 'Kaspi + Telegram'] },
  {
    name: 'Pro',
    price: '2 490 ₸ / ай',
    items: ['∞ тауар · товаров', 'Карта (Stripe)', 'UTM-аналитика', 'Лид-магнит'],
  },
  {
    name: 'Business',
    price: '6 990 ₸ / ай',
    items: ['3 бет · страницы', 'Жазылу · Запись', 'Командалық Telegram'],
  },
];

export default function Landing() {
  return (
    <main className="wrap wide stack" style={{ gap: 32 }}>
      <RefKeeper />
      <header className="center stack">
        <h1 style={{ fontSize: '2.2rem' }}>Bio-дағы сатылатын сілтеме</h1>
        <p className="muted">Ссылка в bio, которая продаёт: товары, оплата Kaspi, заказы сразу в Telegram.</p>
        <div className="row" style={{ justifyContent: 'center' }}>
          <Link className="btn primary small" href="/login">
            Тегін бастау · Начать бесплатно
          </Link>
          <a className="btn small" href="/@demo?utm_source=landing&utm_medium=cta">
            Демо
          </a>
        </div>
      </header>
      <section aria-label="pricing" className="grid3">
        {tiers.map((tier) => (
          <div key={tier.name} className="card stack">
            <strong>{tier.name}</strong>
            <span className="price" style={{ fontSize: '1.4rem' }}>
              {tier.price}
            </span>
            <ul>
              {tier.items.map((i) => (
                <li key={i}>{i}</li>
              ))}
            </ul>
            {tier.name === 'Pro' && (
              <a
                className="btn primary"
                href="/@silteme?utm_source=landing&utm_medium=pricing&utm_campaign=reserve_pro"
                data-fake-door="reserve_pro"
              >
                Pro-ны брондау 990 ₸ · Забронировать
              </a>
            )}
          </div>
        ))}
      </section>
      <footer className="center muted">silteme.kz · Алматы</footer>
    </main>
  );
}
