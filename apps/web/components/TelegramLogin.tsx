'use client';
// Telegram Login Widget → POST /auth/telegram (hash verified server-side) → JWT in localStorage.
import { useEffect, useRef, useState } from 'react';
import { useT } from '@/components/locale';
import { browserApi } from '@/lib/api';

type TgUser = {
  id: number;
  auth_date: number;
  hash: string;
  first_name?: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
};

declare global {
  interface Window {
    onTelegramAuth?: (u: TgUser) => void;
  }
}

export function TelegramLogin({ bot }: { bot: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const { t } = useT();
  const [error, setError] = useState(false);
  useEffect(() => {
    window.onTelegramAuth = async (u) => {
      const ref_ =
        new URLSearchParams(location.search).get('ref') ?? sessionStorage.getItem('silteme_ref') ?? undefined;
      const { data } = await browserApi().POST('/auth/telegram', { body: { ...u, ref: ref_ } });
      if (!data) return setError(true);
      localStorage.setItem('silteme_token', data.access_token);
      location.href = '/dashboard';
    };
    const s = document.createElement('script');
    s.src = 'https://telegram.org/js/telegram-widget.js?22';
    s.async = true;
    s.dataset.telegramLogin = bot;
    s.dataset.size = 'large';
    s.dataset.onauth = 'onTelegramAuth(user)';
    s.dataset.requestAccess = 'write'; // lets the bot message the seller about orders
    ref.current?.appendChild(s);
  }, [bot]);
  return (
    <div className="flex min-h-12 flex-col items-center gap-3">
      <div ref={ref} />
      {error && (
        <p role="alert" className="text-sm text-danger">
          {t('loginError')}
        </p>
      )}
    </div>
  );
}
