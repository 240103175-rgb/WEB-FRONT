import en from '../messages/en.json';
import kk from '../messages/kk.json';
import ru from '../messages/ru.json';

export type Locale = 'kk' | 'ru' | 'en';
export type MsgKey = keyof typeof kk;
export const LOCALES: Locale[] = ['kk', 'ru', 'en'];

const DICTS: Record<Locale, Record<MsgKey, string>> = { kk, ru, en };

export function t(locale: Locale, key: MsgKey): string {
  return DICTS[locale][key] ?? DICTS.ru[key] ?? key;
}

export function pickLocale(v: string | null | undefined, fallback: Locale = 'kk'): Locale {
  return LOCALES.includes(v as Locale) ? (v as Locale) : fallback;
}

/** 249000 KZT → "2 490 ₸" (AC-1.1). Must match apps/api/src/domain/money.ts. */
export function formatMoney(m: { amount_minor: number; currency: string }): string {
  const major = m.amount_minor / 100;
  const n = new Intl.NumberFormat('ru-RU', {
    minimumFractionDigits: Number.isInteger(major) ? 0 : 2,
    maximumFractionDigits: 2,
  })
    .format(major)
    .replace(/[\u00a0\u202f]/g, ' ');
  const sym = ({ KZT: '₸', USD: '$', RUB: '₽' } as Record<string, string>)[m.currency] ?? m.currency;
  return m.currency === 'USD' ? `${sym}${n}` : `${n} ${sym}`;
}

const KK_WEEKDAYS = ['Дс', 'Сс', 'Ср', 'Бс', 'Жм', 'Сн', 'Жс']; // ICU has no short Kazakh weekday names everywhere

/** Slot instants are UTC; buyers see Asia/Almaty wall time (AC-8.1). e.g. "Бс 18.12 13:00". */
export function formatSlot(iso: string, locale: Locale): string {
  const d = new Date(iso);
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Almaty',
      weekday: 'short',
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(d)
      .map((p) => [p.type, p.value]),
  );
  const idx = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(parts.weekday ?? '');
  const wd =
    locale === 'kk'
      ? KK_WEEKDAYS[idx]
      : locale === 'ru'
        ? ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'][idx]
        : parts.weekday;
  return `${wd} ${parts.day}.${parts.month} ${parts.hour}:${parts.minute}`;
}
