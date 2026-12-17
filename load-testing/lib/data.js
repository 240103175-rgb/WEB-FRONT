// Realistic KZ/RU test data helpers for Silteme load-test personas (#32).

const UTM_SOURCES = ['instagram_bio', 'reels_12', 'stories_sale', 'tiktok_bio', 'telegram_channel', 'direct'];
const BUYER_NAMES = ['Arujan', 'Dana', 'Nurlan', 'Madina', 'Timur', 'Aigerim', 'Askar', 'Alina'];

export function pickHandle(seedPages, vu, iter) {
  const idx = ((vu * 31 + iter) % seedPages) + 1;
  if (idx === 1 && iter % 5 === 0) return 'demo';
  return `loadtest_${String(idx).padStart(4, '0')}`;
}

export function pickUtm(vu, iter) {
  return UTM_SOURCES[(vu + iter) % UTM_SOURCES.length];
}

export function randomPhone(vu, iter) {
  const tail = String(1000000 + ((vu * 7919 + iter * 104729) % 8999999));
  return `+7701${tail}`;
}

export function randomName(vu, iter) {
  return BUYER_NAMES[(vu + iter) % BUYER_NAMES.length];
}

export function idempotencyKey(prefix, vu, iter) {
  return `${prefix}-${vu}-${iter}-${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
}

export function isoDateOffset(daysOffset) {
  const d = new Date(Date.now() + daysOffset * 86_400_000);
  return d.toISOString().slice(0, 10);
}

export function traceparentHeader() {
  const hex = (n) => {
    let s = '';
    for (let i = 0; i < n; i++) s += Math.floor(Math.random() * 16).toString(16);
    return s;
  };
  return `00-${hex(32)}-${hex(16)}-01`;
}
