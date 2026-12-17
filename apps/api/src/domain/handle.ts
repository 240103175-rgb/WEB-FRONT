const RESERVED = new Set([
  'admin',
  'api',
  'app',
  'dev',
  'obs',
  'grafana',
  'www',
  'dashboard',
  'login',
  'logout',
  'signup',
  'pricing',
  'help',
  'support',
  'silteme',
  'static',
  'assets',
  'about',
  'terms',
  'privacy',
  'checkout',
  'o',
  'p',
]);

export const HANDLE_RE = /^[a-z0-9_.]{3,30}$/;

export function validateHandle(handle: string): string | null {
  if (!HANDLE_RE.test(handle)) return 'Handle must be 3–30 chars: a-z, 0-9, _ or .';
  if (RESERVED.has(handle)) return 'This handle is reserved';
  return null;
}
