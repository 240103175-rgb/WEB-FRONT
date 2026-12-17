// Booking slots: rules are local wall-clock times in the product's timezone (default Asia/Almaty);
// slots are returned and stored as UTC instants. Pure + deterministic for tests.
import type { WeeklyRule } from '../db/schema.js';

/** Offset (ms) of `timeZone` from UTC at instant `at`. */
function tzOffsetMs(at: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(at);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
    get('second'),
  );
  return asUtc - at.getTime();
}

/** Local wall time (YYYY-MM-DD + HH:MM in tz) → UTC Date. */
export function zonedToUtc(day: string, hhmm: string, timeZone: string): Date {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const [hh, mm] = hhmm.split(':').map(Number) as [number, number];
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const off = tzOffsetMs(new Date(guess), timeZone);
  return new Date(guess - off);
}

/** ISO weekday 1..7 (Mon..Sun) of a calendar date string. */
function isoWeekday(day: string): number {
  const wd = new Date(`${day}T12:00:00Z`).getUTCDay();
  return wd === 0 ? 7 : wd;
}

function* days(from: string, to: string): Generator<string> {
  const end = new Date(`${to}T00:00:00Z`).getTime();
  for (let t = new Date(`${from}T00:00:00Z`).getTime(); t <= end; t += 86_400_000) {
    yield new Date(t).toISOString().slice(0, 10);
  }
}

export interface SlotQuery {
  weekly: WeeklyRule[];
  timeZone: string;
  durationMinutes: number;
  from: string;
  to: string;
  taken: Set<number>; // epoch ms of booked slot starts
  now: Date;
  maxDays?: number;
}

export function computeSlots(q: SlotQuery): { start: Date; end: Date }[] {
  const out: { start: Date; end: Date }[] = [];
  const stepMs = q.durationMinutes * 60_000;
  let count = 0;
  for (const day of days(q.from, q.to)) {
    if (++count > (q.maxDays ?? 31)) break;
    const wd = isoWeekday(day);
    for (const rule of q.weekly.filter((r) => r.weekday === wd)) {
      const ruleEnd = zonedToUtc(day, rule.end, q.timeZone).getTime();
      for (let s = zonedToUtc(day, rule.start, q.timeZone).getTime(); s + stepMs <= ruleEnd; s += stepMs) {
        if (s > q.now.getTime() && !q.taken.has(s))
          out.push({ start: new Date(s), end: new Date(s + stepMs) });
      }
    }
  }
  return out.sort((a, b) => a.start.getTime() - b.start.getTime());
}

/** True if `start` is exactly one of the generated slot starts (prevents booking arbitrary times). */
export function isValidSlot(q: Omit<SlotQuery, 'from' | 'to' | 'taken'>, start: Date): boolean {
  const day = new Date(start.getTime() + tzOffsetMs(start, q.timeZone)).toISOString().slice(0, 10);
  return computeSlots({ ...q, from: day, to: day, taken: new Set() }).some(
    (s) => s.start.getTime() === start.getTime(),
  );
}
