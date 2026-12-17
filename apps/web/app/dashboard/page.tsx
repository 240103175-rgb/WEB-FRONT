import { Dashboard } from '@/components/dashboard/Dashboard';
import { LocaleProvider } from '@/components/locale';

export const metadata = { title: 'Кабинет · Silteme', robots: { index: false } };

export default function DashboardPage() {
  return (
    <LocaleProvider initial="kk">
      <Dashboard />
    </LocaleProvider>
  );
}
