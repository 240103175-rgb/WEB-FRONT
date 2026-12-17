'use client';
import { useEffect } from 'react';

/** Remembers ?ref=<handle> from a "Made with Silteme" badge so signup credits the referrer (growth loop). */
export function RefKeeper() {
  useEffect(() => {
    const ref = new URLSearchParams(location.search).get('ref');
    if (ref && /^[a-z0-9_.]{3,30}$/.test(ref)) sessionStorage.setItem('silteme_ref', ref);
  }, []);
  return null;
}
