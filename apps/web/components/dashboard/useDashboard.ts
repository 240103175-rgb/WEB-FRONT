'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { browserApi } from '@/lib/api';
import type { Link, Order, Page, Product, Stats } from './types';

const day = (offset = 0) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

export function useDashboard() {
  const api = useMemo(() => browserApi(), []);
  const [page, setPage] = useState<Page | null>(null);
  const [links, setLinks] = useState<Link[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [failed, setFailed] = useState(false);

  const reload = useCallback(async () => {
    try {
      const p = await api.GET('/me/page');
      if (p.response.status === 401) {
        location.assign('/login');
        return;
      }
      if (!p.data) throw new Error('page');
      setPage(p.data);
      const [l, pr, o, a] = await Promise.all([
        api.GET('/me/links'),
        api.GET('/me/products'),
        api.GET('/me/orders', { params: { query: { limit: 50 } } }),
        api.GET('/me/analytics/summary', { params: { query: { from: day(-6), to: day() } } }),
      ]);
      setLinks(l.data ?? []);
      setProducts(pr.data ?? []);
      setOrders(o.data?.items ?? []);
      setStats(a.data ?? null);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [api]);

  useEffect(() => {
    if (!localStorage.getItem('silteme_token')) {
      location.assign('/login');
      return;
    }
    void reload();
  }, [reload]);

  return {
    api,
    page,
    setPage,
    links,
    setLinks,
    products,
    setProducts,
    orders,
    setOrders,
    stats,
    failed,
    reload,
  };
}
