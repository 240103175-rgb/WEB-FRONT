'use client';
import { LangSwitch, useT } from '@/components/locale';
import { TelegramLogin } from '@/components/TelegramLogin';
import { Card } from '@/components/ui/card';

export function LoginCard({ bot }: { bot: string }) {
  const { t } = useT();
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 px-4">
      <div className="flex justify-end">
        <LangSwitch />
      </div>
      <Card className="flex flex-col items-center gap-5 p-8 text-center">
        <span className="grid size-12 place-items-center rounded-xl bg-fg text-lg font-bold text-bg">S</span>
        <div className="space-y-2">
          <h1 className="text-2xl font-bold">{t('loginTitle')}</h1>
          <p className="text-muted">{t('loginHint')}</p>
        </div>
        <TelegramLogin bot={bot} />
      </Card>
    </main>
  );
}
