import { describe, expect, it } from 'vitest';
import { computeSlots, isValidSlot, zonedToUtc } from '../../src/domain/slots.js';

const weekly = [{ weekday: 3, start: '10:00', end: '12:00' }]; // Wednesday
const now = new Date('2026-01-01T00:00:00Z');

describe('booking slots in Asia/Almaty (AC-8.1)', () => {
  it('converts Almaty wall time to UTC (UTC+5)', () => {
    expect(zonedToUtc('2026-01-07', '10:00', 'Asia/Almaty').toISOString()).toBe('2026-01-07T05:00:00.000Z');
  });
  it('generates duration-sized slots only on matching weekdays', () => {
    const slots = computeSlots({
      weekly,
      timeZone: 'Asia/Almaty',
      durationMinutes: 30,
      from: '2026-01-05',
      to: '2026-01-11',
      taken: new Set(),
      now,
    });
    expect(slots.map((s) => s.start.toISOString())).toEqual([
      '2026-01-07T05:00:00.000Z',
      '2026-01-07T05:30:00.000Z',
      '2026-01-07T06:00:00.000Z',
      '2026-01-07T06:30:00.000Z',
    ]);
  });
  it('hides taken and past slots', () => {
    const taken = new Set([new Date('2026-01-07T05:00:00Z').getTime()]);
    const slots = computeSlots({
      weekly,
      timeZone: 'Asia/Almaty',
      durationMinutes: 60,
      from: '2026-01-07',
      to: '2026-01-07',
      taken,
      now,
    });
    expect(slots).toHaveLength(1);
    const late = computeSlots({
      weekly,
      timeZone: 'Asia/Almaty',
      durationMinutes: 60,
      from: '2026-01-07',
      to: '2026-01-07',
      taken: new Set(),
      now: new Date('2026-01-07T05:30:00Z'),
    });
    expect(late.map((s) => s.start.toISOString())).toEqual(['2026-01-07T06:00:00.000Z']);
  });
  it('rejects off-grid start times', () => {
    const q = { weekly, timeZone: 'Asia/Almaty', durationMinutes: 30, now };
    expect(isValidSlot(q, new Date('2026-01-07T05:30:00Z'))).toBe(true);
    expect(isValidSlot(q, new Date('2026-01-07T05:10:00Z'))).toBe(false);
    expect(isValidSlot(q, new Date('2026-01-08T05:30:00Z'))).toBe(false);
  });
});
