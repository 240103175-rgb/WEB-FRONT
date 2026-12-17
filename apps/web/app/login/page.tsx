import { TelegramLogin } from '@/components/TelegramLogin';

export default function LoginPage() {
  return (
    <main className="wrap center stack">
      <h1>Silteme</h1>
      <p className="muted">Telegram арқылы кіріңіз · Войдите через Telegram</p>
      <TelegramLogin bot={process.env.NEXT_PUBLIC_TELEGRAM_BOT ?? 'silteme_bot'} />
    </main>
  );
}
