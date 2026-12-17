'use client';
import { ChevronDown, ChevronUp, CalendarClock, FileDown, Package, Pencil, Plus, Trash2 } from 'lucide-react';
import Image from 'next/image';
import { useState } from 'react';
import { toast } from 'sonner';
import { useT } from '@/components/locale';
import { Button } from '@/components/ui/button';
import { Badge, Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Sheet } from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { formatMoney, type MsgKey } from '@/lib/i18n';
import { safeHttpsUrl } from '@/lib/utils';
import { ProductForm } from './ProductForm';
import { productInput, type Api, type Product, type S } from './types';

const ICON = { physical: Package, digital: FileDown, consultation: CalendarClock } as const;

function Row({
  p,
  onToggle,
  onEdit,
  onDelete,
  onMove,
}: {
  p: Product;
  onMove: { up?: () => void; down?: () => void };
  onToggle: (v: boolean) => Promise<void>;
  onEdit: () => void;
  onDelete: () => Promise<void>;
}) {
  const { t } = useT();
  const [busy, setBusy] = useState(false);
  const img = safeHttpsUrl(p.image_url);
  const Icon = ICON[p.type];
  return (
    <Card className="flex items-center gap-2 p-3 sm:gap-3" data-testid="product-row">
      <div className="flex flex-col">
        <Button
          variant="ghost"
          size="sm"
          className="h-7 px-1.5"
          aria-label={t('moveUp')}
          disabled={!onMove.up}
          onClick={onMove.up}
        >
          <ChevronUp className="size-4" />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 px-1.5"
          aria-label={t('moveDown')}
          disabled={!onMove.down}
          onClick={onMove.down}
        >
          <ChevronDown className="size-4" />
        </Button>
      </div>
      <div className="relative grid size-14 shrink-0 place-items-center overflow-hidden rounded-xl bg-subtle">
        {img ? (
          <Image src={img} alt="" fill unoptimized sizes="56px" className="object-cover" />
        ) : (
          <Icon className="size-5 text-muted" aria-hidden />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{p.title}</p>
        <div className="mt-0.5 flex items-center gap-2 text-sm text-muted">
          <span className="tabular font-medium text-fg">{formatMoney(p.price)}</span>
          <Badge>{t(`type_${p.type}` as MsgKey)}</Badge>
        </div>
      </div>
      <Switch
        checked={p.active !== false}
        disabled={busy}
        aria-label={p.active !== false ? t('visible') : t('hidden')}
        onCheckedChange={async (v) => {
          setBusy(true);
          await onToggle(v);
          setBusy(false);
        }}
      />
      <Button variant="ghost" size="icon" aria-label={t('editProduct')} onClick={onEdit}>
        <Pencil className="size-4" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        aria-label={t('deleteProduct')}
        disabled={busy}
        onClick={async () => {
          if (!confirm(t('confirmDelete'))) return;
          setBusy(true);
          await onDelete();
          setBusy(false);
        }}
      >
        <Trash2 className="size-4" />
      </Button>
    </Card>
  );
}

export function ProductsTab({
  api,
  products,
  setProducts,
}: {
  api: Api;
  products: Product[];
  setProducts: (fn: (p: Product[]) => Product[]) => void;
}) {
  const { t } = useT();
  const [editing, setEditing] = useState<Product | 'new' | null>(null);
  const fail = () => toast.error(t('error'));

  async function save(input: S['ProductInput']) {
    const res =
      editing && editing !== 'new'
        ? await api.PATCH('/me/products/{productId}', {
            params: { path: { productId: editing.id } },
            body: input,
          })
        : await api.POST('/me/products', { body: input });
    if (!res.data) return fail();
    const saved = res.data;
    setProducts((ps) =>
      ps.some((x) => x.id === saved.id) ? ps.map((x) => (x.id === saved.id ? saved : x)) : [...ps, saved],
    );
    setEditing(null);
    toast.success(t('saved'));
  }

  async function toggle(p: Product, active: boolean) {
    setProducts((ps) => ps.map((x) => (x.id === p.id ? { ...x, active } : x))); // optimistic
    const res = await api.PATCH('/me/products/{productId}', {
      params: { path: { productId: p.id } },
      body: productInput(p, { active }),
    });
    if (!res.data) {
      setProducts((ps) => ps.map((x) => (x.id === p.id ? p : x)));
      fail();
    }
  }

  async function move(from: number, to: number) {
    const before = products;
    const next = [...products];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item!);
    setProducts(() => next.map((p, i) => ({ ...p, position: i }))); // optimistic
    const res = await api.PUT('/me/products/order', { body: { ids: next.map((p) => p.id) } });
    if (!res.response.ok) {
      setProducts(() => before);
      fail();
    }
  }

  async function remove(p: Product) {
    const res = await api.DELETE('/me/products/{productId}', { params: { path: { productId: p.id } } });
    if (res.response.ok) setProducts((ps) => ps.filter((x) => x.id !== p.id));
    else fail();
  }

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">{t('tabProducts')}</h2>
        {products.length > 0 && (
          <Button size="md" onClick={() => setEditing('new')}>
            <Plus className="size-4" aria-hidden />
            {t('addProduct')}
          </Button>
        )}
      </div>
      {products.length === 0 ? (
        <EmptyState
          icon={Package}
          title={t('productsEmptyTitle')}
          text={t('productsEmptyText')}
          action={
            <Button onClick={() => setEditing('new')}>
              <Plus className="size-4" aria-hidden />
              {t('addProduct')}
            </Button>
          }
        />
      ) : (
        products.map((p, i) => (
          <Row
            key={p.id}
            p={p}
            onMove={{
              up: i > 0 ? () => void move(i, i - 1) : undefined,
              down: i < products.length - 1 ? () => void move(i, i + 1) : undefined,
            }}
            onToggle={(v) => toggle(p, v)}
            onEdit={() => setEditing(p)}
            onDelete={() => remove(p)}
          />
        ))
      )}
      <Sheet
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        title={editing === 'new' ? t('addProduct') : t('editProduct')}
        closeLabel={t('close')}
      >
        {editing !== null && (
          <ProductForm api={api} product={editing === 'new' ? undefined : editing} onSubmit={save} />
        )}
      </Sheet>
    </section>
  );
}
