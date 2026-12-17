import type { Locale } from './i18n';

/** wa.me deep link (works inside Instagram/TikTok in-app browsers). Phone in +7XXXXXXXXXX form. */
export function waLink(phone: string, text?: string): string {
  const base = `https://wa.me/${phone.replace(/\D/g, '')}`;
  return text ? `${base}?text=${encodeURIComponent(text)}` : base;
}

/** Prefilled receipt message the buyer sends to the seller after a Kaspi transfer. */
export function receiptMessage(
  locale: Locale,
  p: { product: string; amount: string; reference: string },
): string {
  if (locale === 'ru')
    return `Здравствуйте! Я оформил(а) заказ через Silteme: ${p.product}. Сумма: ${p.amount}. Заказ №${p.reference}. Отправляю чек.`;
  if (locale === 'en')
    return `Hello! I ordered via Silteme: ${p.product}. Amount: ${p.amount}. Order #${p.reference}. Sending the receipt.`;
  return `Сәлеметсіз бе! Silteme арқылы ${p.product} тапсырыс бердім. Сомасы: ${p.amount}. Тапсырыс №${p.reference}. Чекті жіберемін.`;
}
