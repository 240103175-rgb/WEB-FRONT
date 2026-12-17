// Design evidence for PRs: `SCREENS=1 pnpm test:e2e screens` writes docs/design/*.png (skipped otherwise).
import { expect, test } from '@playwright/test';

const OUT = '../../docs/design';
test.skip(!process.env.SCREENS, 'screenshots only on demand');

test('storefront, checkout sheet and landing', async ({ page }) => {
  await page.goto('/@demo');
  await page.waitForLoadState('networkidle');
  await page.screenshot({ path: `${OUT}/storefront-mobile.png` });
  await page.getByRole('button', { name: 'Сатып алу' }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.waitForTimeout(400); // sheet animation
  await page.screenshot({ path: `${OUT}/checkout-sheet-mobile.png` });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  await page.screenshot({ path: `${OUT}/landing-desktop.png` });
});
