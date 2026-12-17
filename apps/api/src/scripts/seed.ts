// Demo + load-test data: N creators with published pages, links and products (incl. a consultation).
// Usage: SEED_PAGES=500 pnpm db:seed   (handles: demo, loadtest_0001 … loadtest_N)
import { createRuntime } from '../bootstrap.js';
import { availabilityRules, creators, links, pages, products } from '../db/schema.js';
import { uuidv7 } from '../lib/ids.js';

const N = Number(process.env.SEED_PAGES ?? 20);
const rt = await createRuntime(undefined, { migrate: true });
const { db } = rt.ctx;

async function seedPage(handle: string, tgId: number) {
  const creatorId = uuidv7();
  const pageId = uuidv7();
  await db
    .insert(creators)
    .values({ id: creatorId, telegramUserId: tgId, displayName: handle })
    .onConflictDoNothing();
  const inserted = await db
    .insert(pages)
    .values({
      id: pageId,
      creatorId,
      handle,
      title: handle === 'demo' ? 'Aru Shop' : `Shop ${handle}`,
      bio: 'Қолдан жасалған сабын мен шамдар · Алматы · Kaspi ✅',
      theme: { preset: 'steppe', accent_color: '#0E8A6E' },
      contacts: { whatsapp_phone: '+77010000000', instagram_username: handle },
      kaspi: { enabled: true, pay_link: 'https://kaspi.kz/pay/demo', recipient_name: 'Аружан Б.' },
      leadMagnet: { title: 'Тегін гайд: 5 хош иіс', collect: 'email' },
      published: true,
    })
    .onConflictDoNothing()
    .returning({ id: pages.id });
  if (!inserted.length) return;
  await db.insert(links).values([
    { id: uuidv7(), pageId, title: 'Instagram', url: `https://instagram.com/${handle}`, position: 0 },
    { id: uuidv7(), pageId, title: 'Каталог (PDF)', url: 'https://silteme.kz/catalog.pdf', position: 1 },
  ]);
  const consultId = uuidv7();
  await db.insert(products).values([
    {
      id: uuidv7(),
      pageId,
      type: 'physical',
      title: 'Лаванда сабыны',
      description: 'Табиғи, 120 г',
      priceMinor: 249000,
      currency: 'KZT',
      paymentMethods: ['kaspi', 'stripe'],
      stock: 1_000_000,
      position: 0,
    },
    {
      id: uuidv7(),
      pageId,
      type: 'digital',
      title: 'Сабын жасау гайды (PDF)',
      priceMinor: 490000,
      currency: 'KZT',
      paymentMethods: ['kaspi', 'stripe'],
      digitalFileKey: 'guides/soap.pdf',
      position: 1,
    },
    {
      id: consultId,
      pageId,
      type: 'consultation',
      title: '30 мин консультация',
      priceMinor: 990000,
      currency: 'KZT',
      paymentMethods: ['kaspi', 'stripe'],
      durationMinutes: 30,
      position: 2,
    },
  ]);
  await db.insert(availabilityRules).values({
    productId: consultId,
    weekly: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, start: '09:00', end: '21:00' })),
  });
}

async function seedSiltemeFakeDoor() {
  // Fake-door (validation method #2): landing "Reserve Pro" leads to a real checkout on our own page.
  const creatorId = uuidv7();
  const pageId = uuidv7();
  await db
    .insert(creators)
    .values({ id: creatorId, telegramUserId: 2, displayName: 'Silteme' })
    .onConflictDoNothing();
  const ins = await db
    .insert(pages)
    .values({
      id: pageId,
      creatorId,
      handle: 'silteme',
      title: 'Silteme Pro — early access',
      bio: 'Pro тарифін 990 ₸-ге брондаңыз · Забронируйте Pro за 990 ₸ (зачтём в первый месяц)',
      theme: { preset: 'minimal', accent_color: '#0E8A6E' },
      contacts: { telegram_username: 'silteme_support' },
      kaspi: { enabled: true, pay_link: 'https://kaspi.kz/pay/silteme', recipient_name: 'Silteme' },
      published: true,
    })
    .onConflictDoNothing()
    .returning({ id: pages.id });
  if (!ins.length) return;
  await db.insert(products).values({
    id: uuidv7(),
    pageId,
    type: 'digital',
    title: 'Pro early access (депозит)',
    description: '990 ₸ → 1-ші айға есептеледі',
    priceMinor: 99000,
    currency: 'KZT',
    paymentMethods: ['kaspi', 'stripe'],
    position: 0,
  });
}

await seedPage('demo', 1);
await seedSiltemeFakeDoor();
for (let i = 1; i <= N; i++) await seedPage(`loadtest_${String(i).padStart(4, '0')}`, 1000 + i);
console.warn(JSON.stringify({ msg: 'seeded', pages: N + 1 }));
await rt.close();
