'use client';
// Responsive overlay: bottom sheet (vaul) on phones, centred modal (Radix Dialog) on desktop.
import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { Drawer } from 'vaul';

function useIsDesktop(): boolean {
  const [desktop, setDesktop] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const on = () => setDesktop(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return desktop;
}

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  children: ReactNode;
  closeLabel: string;
  /** Portals render under <body>, so the seller's theme must be passed in explicitly. */
  theme?: { name: string; style?: CSSProperties };
};

export function Sheet({ open, onOpenChange, title, description, children, closeLabel, theme }: Props) {
  const desktop = useIsDesktop();
  const header = (Title: typeof Dialog.Title, Desc: typeof Dialog.Description) => (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0 space-y-1">
        <Title className="text-lg font-semibold leading-tight">{title}</Title>
        <Desc className="text-sm text-muted">{description}</Desc>
      </div>
    </div>
  );

  if (desktop) {
    return (
      <Dialog.Root open={open} onOpenChange={onOpenChange}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40 backdrop-blur-[2px]" />
          <Dialog.Content
            data-theme={theme?.name}
            style={theme?.style}
            className="fixed left-1/2 top-1/2 z-50 flex max-h-[90dvh] w-[min(480px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 flex-col gap-5 overflow-y-auto rounded-2xl bg-surface p-6 text-fg"
          >
            {header(Dialog.Title, Dialog.Description)}
            {children}
            <Dialog.Close
              aria-label={closeLabel}
              className="absolute right-3 top-3 grid size-11 place-items-center rounded-full text-muted hover:bg-subtle"
            >
              <X className="size-5" />
            </Dialog.Close>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    );
  }
  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange} repositionInputs={false}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <Drawer.Content
          data-theme={theme?.name}
          style={theme?.style}
          className="fixed inset-x-0 bottom-0 z-50 flex max-h-[92dvh] flex-col rounded-t-3xl bg-surface text-fg outline-none"
        >
          <div className="mx-auto mt-3 h-1.5 w-10 shrink-0 rounded-full bg-border" aria-hidden />
          <div className="flex flex-col gap-5 overflow-y-auto px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-4">
            {header(Drawer.Title, Drawer.Description)}
            {children}
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
