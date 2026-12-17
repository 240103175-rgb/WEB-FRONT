// Money is integer minor units (tiyn). Never floats.
export type Currency = 'KZT' | 'USD' | 'RUB';

export function multiply(amountMinor: number, qty: number): number {
  if (!Number.isSafeInteger(amountMinor) || !Number.isInteger(qty)) throw new Error('integer money only');
  const total = amountMinor * qty;
  if (!Number.isSafeInteger(total)) throw new Error('money overflow');
  return total;
}

/** 249000 KZT → "2 490 ₸" (format shown to KZ buyers, AC-1.1). */
export function formatMoney(amountMinor: number, currency: Currency): string {
  const major = amountMinor / 100;
  const symbol = { KZT: '₸', USD: '$', RUB: '₽' }[currency];
  const n = new Intl.NumberFormat('ru-RU', {
    minimumFractionDigits: Number.isInteger(major) ? 0 : 2,
    maximumFractionDigits: 2,
  })
    .format(major)
    .replace(/[\u00a0\u202f]/g, ' ');
  return currency === 'USD' ? `${symbol}${n}` : `${n} ${symbol}`;
}
