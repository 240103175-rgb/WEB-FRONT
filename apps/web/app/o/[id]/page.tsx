import { OrderStatusView } from '@/components/OrderStatusView';

export const dynamic = 'force-dynamic';

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <main className="wrap">
      <OrderStatusView orderId={id} />
    </main>
  );
}
