'use client';
import type { components } from '@silteme/api-client';
import { Storefront } from '@/components/storefront/Storefront';
import { cn } from '@/lib/utils';

/** Live preview: the real storefront component inside a phone frame, fed with unsaved state. */
export function PhonePreview({
  page,
  className,
}: {
  page: components['schemas']['PublicPage'];
  className?: string;
}) {
  return (
    <div className={cn('mx-auto w-[300px] shrink-0', className)}>
      <div className="rounded-[44px] border border-border bg-fg p-2.5 shadow-sm">
        <div className="relative h-[600px] overflow-hidden rounded-[36px] bg-bg">
          <div
            className="pointer-events-none absolute left-1/2 top-2 z-10 h-5 w-24 -translate-x-1/2 rounded-full bg-fg"
            aria-hidden
          />
          <div className="h-full overflow-y-auto pt-6 [scrollbar-width:none]" aria-label="preview">
            <Storefront page={page} preview />
          </div>
        </div>
      </div>
    </div>
  );
}
