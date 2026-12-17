'use client';
// Route-level error boundary: never a white screen; offer a retry instead.
import { AlertTriangle } from 'lucide-react';
import { useEffect } from 'react';
import { Button } from '@/components/ui/button';

export default function RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('route error', error.digest ?? error.message);
  }, [error]);
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center gap-4 px-6 text-center">
      <span className="grid size-14 place-items-center rounded-full bg-subtle">
        <AlertTriangle className="size-6" aria-hidden />
      </span>
      <h1 className="text-xl font-bold">Бірдеңе дұрыс болмады · Что-то пошло не так</h1>
      <p className="text-muted">Бетті қайта жүктеп көріңіз. · Попробуйте ещё раз.</p>
      <Button onClick={reset}>Қайталау · Повторить</Button>
    </main>
  );
}
