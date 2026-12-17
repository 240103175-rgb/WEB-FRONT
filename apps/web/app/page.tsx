import { Landing } from '@/components/Landing';
import { LocaleProvider } from '@/components/locale';

export default function Home() {
  return (
    <LocaleProvider initial="kk">
      <Landing />
    </LocaleProvider>
  );
}
