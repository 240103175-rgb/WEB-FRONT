// Hybrid k6/browser Chromium persona (#32):
// Measures real Core Web Vitals (LCP, FCP, INP, CLS, TTFB) on a mobile viewport (390x844, Instagram bio traffic)
// while protocol VUs drive the bulk load.
import { browser } from 'k6/browser';
import { check } from 'k6';
import { pickHandle } from '../lib/data.js';

export async function runBrowserVitals(cfg) {
  const handle = pickHandle(cfg.seedPages, __VU, __ITER);
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram',
  });
  const page = await context.newPage();

  try {
    const url = `${cfg.baseUrl}/@${handle}?utm_source=reels_load`;
    await page.goto(url, { waitUntil: 'networkidle', timeout: 15_000 });

    const heading = await page.locator('h1').first().textContent();
    check(heading, { 'browser storefront heading rendered': (t) => Boolean(t && t.trim().length > 0) });

    // Exercise INP by tapping the first buy CTA to open the mobile checkout bottom sheet.
    const buyBtn = page.locator('button').filter({ hasText: /Сатып алу|Купить|Buy/i }).first();
    if ((await buyBtn.count()) > 0) {
      await buyBtn.click();
      await page.waitForTimeout(250);
    }
  } finally {
    await page.close();
    await context.close();
  }
}
