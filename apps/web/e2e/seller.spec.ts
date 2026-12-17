import { createHash, createHmac } from 'node:crypto';
import { expect, test } from '@playwright/test';

const API = 'http://localhost:4100/v1';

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

test('seller: empty state → add first product → visible in live preview', async ({ page, request }) => {
  const res = await request.post(`${API}/auth/telegram`, {
    data: telegramLogin(800_000 + Math.floor(Math.random() * 99_999)),
  });
  const { access_token } = (await res.json()) as { access_token: string };
  await page.addInitScript((tok) => localStorage.setItem('silteme_token', tok), access_token);

  await page.goto('/dashboard');
  await page.getByRole('tab', { name: 'Тауарлар' }).last().click();
  await expect(page.getByText('Алғашқы тауарыңызды қосыңыз')).toBeVisible();

  await page.getByRole('button', { name: 'Тауар қосу' }).click();
  await page.getByLabel('Атауы').fill('Бенто-торт');
  await page.getByLabel('Бағасы, ₸').fill('12500');
  await page.getByRole('button', { name: 'Сақтау' }).click();
  await expect(page.getByText('Сақталды')).toBeVisible();
  await expect(page.getByText('12 500 ₸').first()).toBeVisible();

  // Live preview is its own tab on phones
  await page.getByRole('tab', { name: 'Көрініс' }).click();
  // first() = the phone tab; the desktop side panel is display:none on phones
  await expect(page.getByLabel('preview').getByRole('heading', { name: 'Бенто-торт' }).first()).toBeVisible();
});
