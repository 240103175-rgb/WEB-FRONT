'use client';
// Seller dashboard: tabs on the left, live phone preview on the right (desktop) or as its own tab (mobile).
import { Copy, ExternalLink, LayoutGrid, LogOut, Package, Receipt, Settings, Smartphone } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { LangSwitch, useT } from '@/components/locale';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, Skeleton } from '@/components/ui/card';
import { copyText } from '@/lib/clipboard';
import type { MsgKey } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { OrdersTab } from './OrdersTab';
import { OverviewTab } from './OverviewTab';
import { PhonePreview } from './PhonePreview';
import { ProductsTab } from './ProductsTab';
import { SettingsTab } from './SettingsTab';
import { toPublicPage, type Page } from './types';
import { useDashboard } from './useDashboard';

type Tab = 'store' | 'products' | 'orders' | 'settings' | 'preview';
const TABS: { id: Tab; label: MsgKey; icon: typeof LayoutGrid; mobileOnly?: boolean }[] = [
  { id: 'store', label: 'tabStore', icon: LayoutGrid },
  { id: 'products', label: 'tabProducts', icon: Package },
  { id: 'orders', label: 'tabOrders', icon: Receipt },
  { id: 'settings', label: 'tabSettings', icon: Settings },
  { id: 'preview', label: 'tabPreview', icon: Smartphone, mobileOnly: true },
];

function DashboardSkeleton() {
  return (
    <div className="mx-auto grid w-full max-w-6xl gap-6 px-4 py-6 lg:grid-cols-[1fr_320px]" aria-busy>
      <div className="flex flex-col gap-4">
        <Skeleton className="h-10 w-64" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-24 rounded-card" />
          ))}
        </div>
        <Skeleton className="h-64 rounded-card" />
      </div>
      <Skeleton className="hidden h-[620px] rounded-[44px] lg:block" />
    </div>
  );
}

function TopBar({ page }: { page: Page }) {
  const { t } = useT();
  const url = `${location.origin}/@${page.handle}`;
  return (
    <header className="sticky top-0 z-20 border-b border-border bg-bg/85 backdrop-blur">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-3 px-4">
        <span className="grid size-8 place-items-center rounded-lg bg-fg text-sm font-bold text-bg">S</span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{page.title || page.handle}</p>
          <p className="truncate text-xs text-muted">silteme.kz/@{page.handle}</p>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="hidden sm:inline-flex"
          onClick={async () => ((await copyText(url)) ? toast.success(t('copied')) : toast.error(t('error')))}
        >
          <Copy className="size-4" aria-hidden />
          {t('copyLink')}
        </Button>
        <a
          href={`/@${page.handle}`}
          target="_blank"
          rel="noopener"
          className={buttonVariants({ variant: 'outline', size: 'sm' })}
          aria-label={t('openPage')}
        >
          <ExternalLink className="size-4" aria-hidden />
          <span className="hidden sm:inline">{t('openPage')}</span>
        </a>
        <LangSwitch />
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('logout')}
          onClick={() => {
            localStorage.removeItem('silteme_token');
            location.assign('/');
          }}
        >
          <LogOut className="size-4" />
        </Button>
      </div>
    </header>
  );
}

function TabNav({ tab, setTab }: { tab: Tab; setTab: (t: Tab) => void }) {
  const { t } = useT();
  return (
    <>
      <nav role="tablist" className="mb-6 hidden gap-1 rounded-xl bg-subtle p-1 lg:inline-flex">
        {TABS.filter((x) => !x.mobileOnly).map((x) => (
          <button
            key={x.id}
            role="tab"
            aria-selected={tab === x.id}
            onClick={() => setTab(x.id)}
            className={cn(
              'min-h-10 rounded-lg px-4 text-sm font-semibold transition-colors',
              tab === x.id ? 'bg-surface text-fg shadow-sm' : 'text-muted hover:text-fg',
            )}
          >
            {t(x.label)}
          </button>
        ))}
      </nav>
      <nav
        role="tablist"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        {TABS.map((x) => (
          <button
            key={x.id}
            role="tab"
            aria-selected={tab === x.id}
            onClick={() => setTab(x.id)}
            className={cn(
              'flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium',
              tab === x.id ? 'text-fg' : 'text-muted',
            )}
          >
            <x.icon className="size-5" aria-hidden />
            {t(x.label)}
          </button>
        ))}
      </nav>
    </>
  );
}

export function Dashboard() {
  const { t } = useT();
  const d = useDashboard();
  const [tab, setTab] = useState<Tab>('store');
  const [draft, setDraft] = useState<Page | null>(null);
  const onSaved = useCallback(
    (p: Page) => {
      d.setPage(p);
      setDraft(null);
    },
    [d],
  );
  const previewPage = useMemo(
    () => (d.page ? toPublicPage(draft ?? d.page, d.links, d.products) : null),
    [d.page, draft, d.links, d.products],
  );

  if (d.failed)
    return (
      <Card className="mx-auto mt-16 max-w-sm p-6 text-center">
        <p className="mb-4 font-semibold">{t('errorTitle')}</p>
        <Button onClick={() => void d.reload()}>{t('retry')}</Button>
      </Card>
    );
  if (!d.page || !previewPage || d.orders === null) return <DashboardSkeleton />;

  return (
    <div className="min-h-dvh pb-24 lg:pb-10">
      <TopBar page={draft ?? d.page} />
      <div className="mx-auto grid w-full max-w-6xl gap-8 px-4 py-6 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0">
          <TabNav tab={tab} setTab={setTab} />
          {tab === 'store' && (
            <OverviewTab api={d.api} stats={d.stats} links={d.links} setLinks={(fn) => d.setLinks(fn)} />
          )}
          {tab === 'products' && (
            <ProductsTab api={d.api} products={d.products} setProducts={(fn) => d.setProducts(fn)} />
          )}
          {tab === 'orders' && (
            <OrdersTab api={d.api} orders={d.orders} setOrders={(fn) => d.setOrders(fn)} />
          )}
          {tab === 'settings' && (
            <SettingsTab api={d.api} page={d.page} onDraft={setDraft} onSaved={onSaved} />
          )}
          {tab === 'preview' && <PhonePreview page={previewPage} className="lg:hidden" />}
        </div>
        <aside className="hidden lg:block">
          <div className="sticky top-24 flex flex-col items-center gap-3">
            <p className="text-sm font-medium text-muted">{t('preview')}</p>
            <PhonePreview page={previewPage} />
          </div>
        </aside>
      </div>
    </div>
  );
}
