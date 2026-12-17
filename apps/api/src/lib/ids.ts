import { randomBytes } from 'node:crypto';

/** RFC 9562 UUIDv7: 48-bit unix ms timestamp + random; time-ordered → index-friendly. */
export function uuidv7(now = Date.now()): string {
  const b = randomBytes(16);
  b.writeUIntBE(now, 0, 6);
  b[6] = ((b[6] ?? 0) & 0x0f) | 0x70;
  b[8] = ((b[8] ?? 0) & 0x3f) | 0x80;
  const h = b.toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const REF_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I — readable in a Kaspi comment

/** Short order reference buyers put into the Kaspi transfer comment, e.g. SLT-4K9Q7M. */
export function orderReference(): string {
  const bytes = randomBytes(6);
  let s = '';
  for (const byte of bytes) s += REF_ALPHABET[byte % REF_ALPHABET.length];
  return `SLT-${s}`;
}
