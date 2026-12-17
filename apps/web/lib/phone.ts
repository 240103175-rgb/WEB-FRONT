/** Kazakhstan mobile numbers: +7 7XX XXX XX XX. Stored and sent to the API as +7XXXXXXXXXX. */

/** Digits after the country code, max 10. Accepts "8 701…", "+7 701…", "701…". */
export function nationalDigits(input: string): string {
  const s = input.trim();
  let d = s.replace(/\D/g, '');
  if (s.startsWith('+7')) d = d.slice(1);
  else if (d.length === 11 && d.startsWith('7')) d = d.slice(1);
  d = d.replace(/^8/, ''); // trunk prefix "8": Kazakh national numbers always start with 7
  return d.slice(0, 10);
}

/**
 * As-you-type mask: "+7 (701) 234-56-78". Separators are only added once the next digit exists,
 * so Backspace never gets stuck on a ")" or "-".
 */
export function formatPhone(input: string): string {
  const d = nationalDigits(input);
  if (!d) return '+7 ';
  let out = `+7 (${d.slice(0, 3)}`;
  if (d.length > 3) out += `) ${d.slice(3, 6)}`;
  if (d.length > 6) out += `-${d.slice(6, 8)}`;
  if (d.length > 8) out += `-${d.slice(8, 10)}`;
  return out;
}

/** "+7 (701) 234-56-78" → "+77012345678" (API pattern ^\+7\d{10}$). */
export function toE164(input: string): string {
  return `+7${nationalDigits(input)}`;
}

export const KZ_MOBILE_RE = /^\+77\d{9}$/;
