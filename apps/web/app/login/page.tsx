import { LocaleProvider } from '@/components/locale';
import { LoginCard } from '@/components/LoginCard';

export default function LoginPage() {
  return (
    <LocaleProvider initial="kk">
      <LoginCard bot={process.env.NEXT_PUBLIC_TELEGRAM_BOT ?? 'silteme_bot'} />
    </LocaleProvider>
  );
}
