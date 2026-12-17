'use client';
// View + click beacons (fire-and-forget → API 202 → Redis buffer). Keeps UTM for checkout attribution (AC-6.1).
import { useEffect } from 'react';
import { API_URL } from '@/lib/api';

function sessionId(): string {
  let s = sessionStorage.getItem('silteme_sid');
  if (!s) {
    s = crypto.randomUUID();
    sessionStorage.setItem('silteme_sid', s);
  }
  return s;
}

export function utmSource(): string | null {
  if (typeof window === 'undefined') return null;
  return sessionStorage.getItem('silteme_utm');
}

function send(handle: string, kind: string, targetId?: string | null) {
  const body = JSON.stringify({
    kind,
    target_id: targetId ?? null,
    session_id: sessionId(),
    utm: utmSource() ? { source: utmSource() } : undefined,
    referrer: document.referrer ? document.referrer.slice(0, 512) : null,
  });
  const url = `${API_URL}/v1/public/pages/${handle}/events`;
  // sendBeacon survives navigation; the API parses text/plain bodies as JSON.
  const blob = new Blob([body], { type: 'text/plain' }); // CORS-safelisted → no preflight
  if (!navigator.sendBeacon?.(url, blob))
    void fetch(url, {
      method: 'POST',
      body,
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
    });
}

export function track(handle: string, kind: string, targetId?: string | null) {
  try {
    send(handle, kind, targetId);
  } catch {
    /* analytics must never break the page */
  }
}

export function Beacon({ handle }: { handle: string }) {
  useEffect(() => {
    const src = new URLSearchParams(location.search).get('utm_source');
    if (src) sessionStorage.setItem('silteme_utm', src.slice(0, 64));
    track(handle, 'view');
    const onClick = (e: MouseEvent) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-track]');
      if (el) track(handle, el.dataset.track!, el.dataset.target ?? null);
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [handle]);
  return null;
}
