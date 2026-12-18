import type { Metadata } from 'next';
import { ExamplesView } from '@/components/showcase/ExamplesView';
import { LocaleProvider } from '@/components/locale';

export const metadata: Metadata = {
  title: 'Instagram-дүкендер мысалдары · Silteme',
  description: '20 example Instagram storefronts built with Silteme: products, bookings, Kaspi payments.',
};

export default function ExamplesPage() {
  return (
    <LocaleProvider initial="kk">
      <ExamplesView />
    </LocaleProvider>
  );
}
