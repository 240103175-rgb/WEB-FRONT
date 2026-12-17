import { clsx, type ClassValue } from 'clsx';
import type { CSSProperties } from 'react';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/** Only https:// links are ever rendered or saved (blocks javascript:, data:, http:). */
const OWN_API_ORIGIN = new URL(process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000').origin;

export function safeHttpsUrl(v: string | null | undefined): string | null {
  if (!v) return null;
  try {
    const u = new URL(v);
    // https only — plus our own API origin, which serves uploads from local storage in dev/CI.
    return u.protocol === 'https:' || u.origin === OWN_API_ORIGIN ? u.toString() : null;
  } catch {
    return null;
  }
}

/** API theme presets → the three design themes. */
export type ThemeName = 'light' | 'dark' | 'sand';
export function themeOf(preset: string | null | undefined): ThemeName {
  if (preset === 'almaty_night') return 'dark';
  if (preset === 'steppe' || preset === 'bazaar') return 'sand';
  return 'light';
}
export const THEME_PRESET: Record<ThemeName, 'minimal' | 'almaty_night' | 'steppe'> = {
  light: 'minimal',
  dark: 'almaty_night',
  sand: 'steppe',
};

/** Readable text colour on top of an arbitrary seller accent (WCAG relative luminance). */
export function contrastOn(hex: string): '#ffffff' | '#111827' {
  const n = Number.parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  const lum = 0.2126 * (ch[0] ?? 0) + 0.7152 * (ch[1] ?? 0) + 0.0722 * (ch[2] ?? 0);
  return lum > 0.4 ? '#111827' : '#ffffff';
}

/** Seller accent → CSS variables (with a readable foreground) for any themed subtree or portal. */
export function themeStyle(page: { theme?: { accent_color?: string } | null }): CSSProperties | undefined {
  const accent = page.theme?.accent_color;
  if (!accent) return undefined;
  return { ['--accent' as string]: accent, ['--accent-fg' as string]: contrastOn(accent) };
}
