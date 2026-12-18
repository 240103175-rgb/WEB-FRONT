import { LocaleProvider } from '@/components/locale';
import { LoginCard } from '@/components/LoginCard';
import { telegramBot } from '@/lib/telegram';

export default function LoginPage() {
  return (
    <LocaleProvider initial="kk">
      <LoginCard bot={telegramBot()} />
    </LocaleProvider>
  );
}
