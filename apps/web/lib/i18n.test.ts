import { describe, expect, it } from 'vitest';
import en from '../messages/en.json';
import kk from '../messages/kk.json';
import ru from '../messages/ru.json';
import { formatMoney, formatSlot } from './i18n';

describe('i18n', () => {
  it('every user-facing key exists in kk, ru and en (AGENTS.md)', () => {
    expect(Object.keys(kk).sort()).toEqual(Object.keys(ru).sort());
    expect(Object.keys(kk).sort()).toEqual(Object.keys(en).sort());
    for (const d of [kk, ru, en]) for (const v of Object.values(d)) expect(v.trim()).not.toBe('');
  });
  it('formats tenge like the API (AC-1.1)', () => {
    expect(formatMoney({ amount_minor: 249000, currency: 'KZT' })).toBe('2 490 ₸');
  });
  it('renders slots in Asia/Almaty', () => {
    expect(formatSlot('2026-01-07T05:00:00Z', 'en')).toBe('Wed 07.01 10:00');
    expect(formatSlot('2026-01-07T05:00:00Z', 'kk')).toBe('Ср 07.01 10:00');
  });
});
