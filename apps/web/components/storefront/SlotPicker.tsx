'use client';
import { useEffect, useMemo, useState } from 'react';
import { useT } from '@/components/locale';
import { Skeleton } from '@/components/ui/card';
import { browserApi } from '@/lib/api';
import { formatSlot } from '@/lib/i18n';
import { cn } from '@/lib/utils';

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/** Free slots for the next 14 days, grouped by Asia/Almaty day. */
export function SlotPicker({
  productId,
  value,
  onChange,
  error,
  version,
}: {
  productId: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  version: number;
}) {
  const { t, locale } = useT();
  const api = useMemo(() => browserApi(), []);
  const [slots, setSlots] = useState<{ start: string }[] | null>(null);

  useEffect(() => {
    setSlots(null);
    const now = new Date();
    void api
      .GET('/public/products/{productId}/slots', {
        params: {
          path: { productId },
          query: { from: isoDay(now), to: isoDay(new Date(now.getTime() + 13 * 86_400_000)) },
        },
      })
      .then(({ data }) => setSlots(data?.slots ?? []))
      .catch(() => setSlots([]));
  }, [api, productId, version]);

  const days = useMemo(() => {
    const map = new Map<string, { start: string; time: string }[]>();
    for (const s of slots ?? []) {
      const label = formatSlot(s.start, locale);
      const cut = label.lastIndexOf(' ');
      const day = label.slice(0, cut);
      map.set(day, [...(map.get(day) ?? []), { start: s.start, time: label.slice(cut + 1) }]);
    }
    return [...map.entries()];
  }, [slots, locale]);

  return (
    <fieldset className="flex flex-col gap-2" aria-describedby={error ? 'slot-error' : undefined}>
      <legend className="mb-1 text-sm font-medium">{t('pickSlot')}</legend>
      {slots === null && (
        <div className="grid grid-cols-4 gap-2" aria-busy>
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-11" />
          ))}
        </div>
      )}
      {slots?.length === 0 && <p className="rounded-xl bg-subtle p-4 text-sm text-muted">{t('noSlots')}</p>}
      <div className="flex max-h-64 flex-col gap-3 overflow-y-auto">
        {days.map(([day, items]) => (
          <div key={day} className="flex flex-col gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted">{day}</span>
            <div className="grid grid-cols-4 gap-2">
              {items.map((s) => (
                <button
                  key={s.start}
                  type="button"
                  data-testid="slot"
                  aria-pressed={value === s.start}
                  onClick={() => onChange(s.start)}
                  className={cn(
                    'tabular min-h-11 rounded-xl border text-sm font-semibold transition-colors',
                    value === s.start
                      ? 'border-fg bg-fg text-bg'
                      : 'border-border bg-surface hover:bg-subtle',
                  )}
                >
                  {s.time}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      {error && (
        <p id="slot-error" role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </fieldset>
  );
}
