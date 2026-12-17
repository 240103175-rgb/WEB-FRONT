import { createHash, createHmac } from 'node:crypto';
import { expect, test } from '@playwright/test';

const API = 'http://localhost:4100/v1';

/** Sign a Telegram Login payload with the mock bot token used in E2E (never a real token). */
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

test('AC-1.1 public page renders links, products and ₸ prices', async ({ page }) => {
  await page.goto('/@demo?utm_source=e2e');
  await expect(page.getByRole('heading', { name: 'Aru Shop' })).toBeVisible();
  await expect(page.getByText('2 490 ₸')).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'links' }).getByRole('link', { name: 'Instagram' }),
  ).toBeVisible();
  await expect(page.getByText('Silteme арқылы жасалған')).toBeVisible(); // growth-loop badge
});

test('AC-1.4 unknown handle shows a 404 page', async ({ page }) => {
  const res = await page.goto('/@no_such_shop');
  expect(res?.status()).toBe(404);
  await expect(page.getByText('404')).toBeVisible();
});

test('core flow: book a consultation slot → Kaspi instructions → "I paid" → awaiting seller', async ({
  page,
}) => {
  await page.goto('/@demo');
  await page.waitForLoadState('networkidle'); // hydrated (beacon fired) before interacting
  await page.getByRole('button', { name: 'Жазылу' }).click();
  const slot = page.locator('.slot').first();
  await expect(slot).toBeVisible();
  await slot.click();
  await page.locator('input[name=name]').fill('E2E Buyer');
  await page.locator('input[name=phone]').fill('+77011234567');
  await page.getByRole('button', { name: 'Тапсырыс беру' }).click();
  await expect(page).toHaveURL(/\/o\//);
  await expect(page.getByTestId('reference')).toHaveText(/^SLT-/);
  await page.screenshot({ path: 'test-results/kaspi-instructions.png', fullPage: true });
  await page.getByRole('button', { name: 'Мен төледім' }).click();
  await expect(page.getByTestId('order-status')).toHaveText('Сатушы төлемді тексеруде');
});

test('AC-1.3 a creator edit is visible on the public page within 5 s', async ({ page, request }) => {
  const login = await request.post(`${API}/auth/telegram`, {
    data: telegramLogin(900_000 + Math.floor(Math.random() * 99_999)),
  });
  const { access_token } = await login.json();
  const headers = { Authorization: `Bearer ${access_token}` };
  const handle = `e2e_${Date.now().toString(36)}`;
  await request.patch(`${API}/me/page`, { headers, data: { handle, title: 'Before', published: true } });
  await page.goto(`/@${handle}`);
  await expect(page.getByRole('heading', { name: 'Before' })).toBeVisible();
  await request.patch(`${API}/me/page`, { headers, data: { title: 'After' } });
  await expect(async () => {
    await page.reload();
    await expect(page.getByRole('heading', { name: 'After' })).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 5000 });
});
