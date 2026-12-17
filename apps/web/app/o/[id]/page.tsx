import { LocaleProvider } from '@/components/locale';
import { OrderView } from '@/components/order/OrderView';

export const dynamic = 'force-dynamic';

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <LocaleProvider initial="kk">
      <main className="mx-auto min-h-dvh w-full max-w-[480px] px-4 py-8">
        <OrderView orderId={id} />
      </main>
    </LocaleProvider>
  );
}
