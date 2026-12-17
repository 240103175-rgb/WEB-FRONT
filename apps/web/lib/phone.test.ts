import { describe, expect, it } from 'vitest';
import { formatPhone, KZ_MOBILE_RE, toE164 } from './phone';
import { receiptMessage, waLink } from './whatsapp';
import { contrastOn, safeHttpsUrl, themeOf } from './utils';

describe('phone mask', () => {
  it('formats progressively', () => {
    expect(formatPhone('7')).toBe('+7 (7');
    expect(formatPhone('701')).toBe('+7 (701');
    expect(formatPhone('+7 ')).toBe('+7 '); // deleting back to the prefix never re-adds digits
    expect(formatPhone('+7 (7012')).toBe('+7 (701) 2');
    // typing "8 701…" key by key: the leading trunk 8 is dropped, never becomes a national digit
    let v = '+7 ';
    for (const ch of '87012345678') v = formatPhone(v + ch);
    expect(v).toBe('+7 (701) 234-56-78');
    expect(formatPhone('7012345678')).toBe('+7 (701) 234-56-78');
  });
  it('accepts 8 / +7 prefixes and normalises to E.164', () => {
    expect(toE164('8 701 234 56 78')).toBe('+77012345678');
    expect(toE164('+7 (701) 234-56-78')).toBe('+77012345678');
    expect(KZ_MOBILE_RE.test(toE164('8 701 234 56 78'))).toBe(true);
    expect(KZ_MOBILE_RE.test(toE164('701 234'))).toBe(false);
  });
});

describe('whatsapp receipt', () => {
  it('builds a prefilled wa.me link', () => {
    const msg = receiptMessage('kk', { product: 'Торт', amount: '12 500 ₸', reference: 'SLT-ABC123' });
    expect(msg).toContain('Сомасы: 12 500 ₸');
    expect(msg).toContain('№SLT-ABC123');
    expect(waLink('+77012345678', msg)).toMatch(/^https:\/\/wa\.me\/77012345678\?text=/);
  });
});

describe('security + theme helpers', () => {
  it('only allows https links', () => {
    expect(safeHttpsUrl('javascript:alert(1)')).toBeNull();
    expect(safeHttpsUrl('http://x.kz')).toBeNull();
    expect(safeHttpsUrl('https://kaspi.kz/pay/x')).toBe('https://kaspi.kz/pay/x');
  });
  it('maps presets and picks readable text on accents', () => {
    expect(themeOf('almaty_night')).toBe('dark');
    expect(themeOf('steppe')).toBe('sand');
    expect(themeOf(undefined)).toBe('light');
    expect(contrastOn('#111827')).toBe('#ffffff');
    expect(contrastOn('#fde68a')).toBe('#111827');
  });
});
