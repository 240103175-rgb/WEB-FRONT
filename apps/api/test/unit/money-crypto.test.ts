import { describe, expect, it } from 'vitest';
import { formatMoney, multiply } from '../../src/domain/money.js';
import { validateHandle } from '../../src/domain/handle.js';
import { Pii, maskPhone } from '../../src/lib/crypto.js';
import { orderReference, uuidv7 } from '../../src/lib/ids.js';

describe('money (integer tiyn, AC-1.1 format)', () => {
  it('formats ₸ with a space thousands separator', () => {
    expect(formatMoney(249000, 'KZT')).toBe('2 490 ₸');
    expect(formatMoney(150, 'KZT')).toBe('1,50 ₸');
  });
  it('refuses floats and overflow', () => {
    expect(() => multiply(1.5, 2)).toThrow();
    expect(() => multiply(Number.MAX_SAFE_INTEGER, 2)).toThrow();
    expect(multiply(249000, 3)).toBe(747000);
  });
});

describe('PII crypto', () => {
  const pii = new Pii(Buffer.alloc(32, 7).toString('base64'));
  it('round-trips and is non-deterministic', () => {
    const a = pii.encrypt('+77011234567');
    expect(a).not.toBe(pii.encrypt('+77011234567'));
    expect(pii.decrypt(a)).toBe('+77011234567');
  });
  it('hash is deterministic and case-insensitive (dedupe)', () => {
    expect(pii.hash('A@b.kz')).toBe(pii.hash(' a@B.kz '));
  });
  it('masks phones', () => expect(maskPhone('4567')).toBe('+7 *** *** 45 67'));
});

describe('ids + handles', () => {
  it('uuidv7 is version 7 and time-ordered', () => {
    const a = uuidv7(1000);
    const b = uuidv7(2000);
    expect(a[14]).toBe('7');
    expect(a < b).toBe(true);
  });
  it('order references are readable', () => expect(orderReference()).toMatch(/^SLT-[A-HJ-NP-Z2-9]{6}$/));
  it('rejects reserved and malformed handles', () => {
    expect(validateHandle('admin')).not.toBeNull();
    expect(validateHandle('AB')).not.toBeNull();
    expect(validateHandle('aru_shop')).toBeNull();
  });
});
