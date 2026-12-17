// #44: upload a product photo, reorder products, Kaspi Gold on the buyer page, WhatsApp to the buyer.
import { createHash, createHmac } from 'node:crypto';
import { expect, test } from '@playwright/test';

const API = 'http://localhost:4100/v1';
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

function telegramLogin(id: number) {
  const data: Record<string, string | number> = {
    id,
    username: `e2e${id}`,
    auth_date: Math.floor(Date.now() / 1000),
  };
  const check = Object.keys(data)
    .sort()
    .map((k) => `${k}=${data[k]}`)
    .join('\n');
  const secret = createHash('sha256').update('000000:mock').digest();
  return { ...data, hash: createHmac('sha256', secret).update(check).digest('hex') };
}

test('seller: upload photo, reorder, Kaspi Gold reaches buyer, one tap to buyer WhatsApp', async ({
  page,
  request,
  context,
}) => {
  await context.route('https://wa.me/**', (r) => r.fulfill({ status: 200, body: 'wa' }));
  const login = await request.post(`${API}/auth/telegram`, {
    data: telegramLogin(700_000 + Math.floor(Math.random() * 99_999)),
  });
  const { access_token: token } = (await login.json()) as { access_token: string };
  const auth = { authorization: `Bearer ${token}` };
  const handle = `e2e${Date.now() % 1_000_000}`;
  await request.patch(`${API}/me/page`, {
    headers: auth,
    data: {
      handle,
      title: 'E2E Shop',
      published: true,
      kaspi: { enabled: true, pay_link: 'https://kaspi.kz/pay/x' },
    },
  });
  for (const title of ['Бірінші', 'Екінші'])
    await request.post(`${API}/me/products`, {
      headers: auth,
      data: {
        type: 'physical',
        title,
        price: { amount_minor: 100_000, currency: 'KZT' },
        payment_methods: ['kaspi'],
      },
    });
  await page.addInitScript((tok) => localStorage.setItem('silteme_token', tok), token);

  // Settings → Kaspi Gold (masked input)
  await page.goto('/dashboard');
  await page.getByRole('tab', { name: 'Баптаулар' }).last().click();
  await page.locator('#st-gold').fill('87015554433');
  await expect(page.locator('#st-gold')).toHaveValue('+7 (701) 555-44-33');
  await page.getByRole('button', { name: 'Сақтау' }).last().click();
  await expect(page.getByText('Сақталды')).toBeVisible();

  // Products → reorder, then upload a photo for the first one
  await page.getByRole('tab', { name: 'Тауарлар' }).last().click();
  const rows = page.getByTestId('product-row');
  await expect(rows.first()).toContainText('Бірінші');
  await rows.nth(1).getByRole('button', { name: 'Жоғары' }).click();
  await expect(rows.first()).toContainText('Екінші');
  await rows.first().getByRole('button', { name: 'Тауарды өңдеу' }).click();
  await page.getByTestId('upload-image').setInputFiles({ name: 'p.png', mimeType: 'image/png', buffer: PNG });
  await expect(page.getByText('Жүктелді')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Сақтау' }).click();
  await expect(rows.first().locator('img')).toBeVisible();

  // Buyer sees the new order and the Kaspi Gold number
  const pub = (await (await request.get(`${API}/public/pages/${handle}`)).json()) as {
    products: { id: string; title: string }[];
  };
  expect(pub.products[0]!.title).toBe('Екінші');
  await page.goto(`/@${handle}`);
  await page.getByRole('button', { name: 'Сатып алу' }).first().click();
  await page.locator('input[name=name]').fill('Dana');
  await page.locator('input[name=phone]').fill('7011234567');
  await page.getByLabel('Жеткізу мекенжайы').fill('Алматы, Абай 1');
  await page.getByRole('button', { name: 'Тапсырыс беру' }).click();
  await expect(page.getByTestId('kaspi-gold')).toContainText('+7 (701) 555-44-33');

  // Seller → one tap to the buyer's WhatsApp
  await page.goto('/dashboard');
  await page.getByRole('tab', { name: 'Тапсырыстар' }).last().click();
  await expect(page.getByTestId('order-whatsapp').first()).toHaveAttribute(
    'href',
    /^https:\/\/wa\.me\/77011234567\?text=/,
  );
});
