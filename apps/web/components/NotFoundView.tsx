import { SearchX } from 'lucide-react';
import Link from 'next/link';
import { buttonVariants } from '@/components/ui/button';

/** Bilingual 404 (rendered on the server, before any client locale is known). */
export function NotFoundView() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-[420px] flex-col items-center justify-center gap-4 px-6 text-center">
      <span className="grid size-14 place-items-center rounded-full bg-subtle">
        <SearchX className="size-6 text-muted" aria-hidden />
      </span>
      <p className="text-sm font-semibold text-muted">404</p>
      <h1 className="text-2xl font-bold">Бет табылмады</h1>
      <p className="text-muted">
        Сілтеме қате болуы мүмкін не бет әлі жарияланбаған.
        <br />
        Страница не найдена или ещё не опубликована.
      </p>
      <Link href="/" className={buttonVariants({ variant: 'outline' })}>
        Silteme
      </Link>
    </main>
  );
}
