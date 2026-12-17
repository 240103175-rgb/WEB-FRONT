'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import { CheckCircle2, Gift } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { utmSource } from '@/components/Beacon';
import { useT } from '@/components/locale';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { browserApi, newIdempotencyKey } from '@/lib/api';
import { errorKey } from '@/lib/errors';
import { formatPhone, KZ_MOBILE_RE, toE164 } from '@/lib/phone';

type Collect = 'email' | 'phone' | 'both';

export function LeadForm({
  handle,
  title,
  collect = 'email',
  preview,
}: {
  handle: string;
  title: string;
  collect?: Collect;
  preview: boolean;
}) {
  const { t } = useT();
  const api = useMemo(() => browserApi(), []);
  const key = useMemo(() => newIdempotencyKey(), []);
  const [done, setDone] = useState(false);
  const schema = useMemo(
    () =>
      z.object({
        email: collect === 'phone' ? z.string() : z.string().trim().email(t('errEmail')),
        phone:
          collect === 'email'
            ? z.string()
            : z.string().refine((v) => KZ_MOBILE_RE.test(toE164(v)), t('errPhone')),
        consent: z.literal(true, { errorMap: () => ({ message: t('required') }) }),
      }),
    [collect, t],
  );
  const { register, control, handleSubmit, formState } = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { email: '', phone: '+7 ', consent: undefined as unknown as true },
  });

  async function onSubmit(v: z.infer<typeof schema>) {
    if (preview) return;
    const res = await api
      .POST('/public/pages/{handle}/leads', {
        params: { path: { handle }, header: { 'Idempotency-Key': key } },
        body: {
          email: collect === 'phone' ? null : v.email,
          phone: collect === 'email' ? null : toE164(v.phone),
          consent: true,
          utm_source: utmSource(),
        },
      })
      .catch(() => null);
    if (res?.data) setDone(true);
    else toast.error(t(errorKey(res?.response.status)));
  }

  if (done)
    return (
      <Card className="flex items-center gap-3 p-4" role="status">
        <CheckCircle2 className="size-5 text-success" aria-hidden />
        <span className="font-medium">{t('thanks')}</span>
      </Card>
    );
  const e = formState.errors;
  return (
    <Card className="p-4">
      <form noValidate onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-subtle">
            <Gift className="size-5" aria-hidden />
          </span>
          <strong className="text-[16px] leading-snug">{title}</strong>
        </div>
        {collect !== 'phone' && (
          <Input
            type="email"
            inputMode="email"
            autoComplete="email"
            placeholder="email@example.com"
            aria-label="email"
            aria-invalid={!!e.email}
            {...register('email')}
          />
        )}
        {e.email && <p className="text-sm text-danger">{e.email.message}</p>}
        {collect !== 'email' && (
          <Controller
            control={control}
            name="phone"
            render={({ field }) => (
              <Input
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                aria-label={t('phone')}
                value={field.value}
                onChange={(ev) => field.onChange(formatPhone(ev.target.value))}
                onBlur={field.onBlur}
              />
            )}
          />
        )}
        {e.phone && <p className="text-sm text-danger">{e.phone.message}</p>}
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-muted">
          <input type="checkbox" className="size-5 accent-[var(--accent)]" {...register('consent')} />
          {t('consent')}
        </label>
        {e.consent && <p className="text-sm text-danger">{e.consent.message}</p>}
        <Button type="submit" block loading={formState.isSubmitting}>
          {t('leadCta')}
        </Button>
      </form>
    </Card>
  );
}
