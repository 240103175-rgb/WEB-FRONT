'use client';
// 3-step checkout in a bottom sheet (mobile) / modal (desktop): details → pay → confirm.
// RHF + Zod on the client; the API validates again with its own Zod schemas.
import { zodResolver } from '@hookform/resolvers/zod';
import type { PublicPage, PublicProduct } from '@silteme/api-client';
import { Minus, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Controller, useForm, type Control } from 'react-hook-form';
import { toast } from 'sonner';
import { withRetry } from '@/lib/retry';
import { z } from 'zod';
import { utmSource } from '@/components/Beacon';
import { useT } from '@/components/locale';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input, Textarea } from '@/components/ui/input';
import { Sheet } from '@/components/ui/sheet';
import { browserApi, newIdempotencyKey } from '@/lib/api';
import { errorKey, problemDetail } from '@/lib/errors';
import { formatMoney, type MsgKey } from '@/lib/i18n';
import { saveOrderContext } from '@/lib/orderContext';
import { formatPhone, KZ_MOBILE_RE, toE164 } from '@/lib/phone';
import { cn, safeHttpsUrl, themeOf, themeStyle } from '@/lib/utils';
import { SlotPicker } from './SlotPicker';

type Method = 'kaspi' | 'stripe';

function makeSchema(product: PublicProduct, t: (k: MsgKey) => string) {
  return z.object({
    name: z.string().trim().min(2, t('errName')).max(80),
    phone: z.string().refine((v) => KZ_MOBILE_RE.test(toE164(v)), t('errPhone')),
    email: z.union([z.literal(''), z.string().trim().email(t('errEmail'))]),
    address:
      product.type === 'physical' ? z.string().trim().min(5, t('errAddress')).max(300) : z.string().max(300),
    comment: z.string().max(500),
    quantity: z.number().int().min(1).max(50),
    method: z.enum(['kaspi', 'stripe']),
    slot: product.type === 'consultation' ? z.string().min(1, t('errSlot')) : z.string(),
  });
}
type Values = z.infer<ReturnType<typeof makeSchema>>;

function MethodPicker({ control, methods }: { control: Control<Values>; methods: Method[] }) {
  const { t } = useT();
  if (methods.length < 2) return null;
  return (
    <Controller
      control={control}
      name="method"
      render={({ field }) => (
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">{t('payMethod')}</span>
          <div role="radiogroup" aria-label={t('payMethod')} className="grid grid-cols-2 gap-2">
            {methods.map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={field.value === m}
                onClick={() => field.onChange(m)}
                className={cn(
                  'min-h-12 rounded-xl border text-[15px] font-semibold transition-colors',
                  field.value === m
                    ? 'border-accent bg-accent/10 text-fg ring-1 ring-accent'
                    : 'border-border bg-surface hover:bg-subtle',
                )}
              >
                {m === 'kaspi' ? t('payKaspi') : t('payCard')}
              </button>
            ))}
          </div>
        </div>
      )}
    />
  );
}

function QtyStepper({ control }: { control: Control<Values> }) {
  const { t } = useT();
  return (
    <Controller
      control={control}
      name="quantity"
      render={({ field }) => (
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium">{t('quantity')}</span>
          <div className="flex items-center gap-1 rounded-xl border border-border p-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="−"
              disabled={field.value <= 1}
              onClick={() => field.onChange(field.value - 1)}
            >
              <Minus className="size-4" />
            </Button>
            <span className="tabular w-8 text-center font-semibold" aria-live="polite">
              {field.value}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="+"
              disabled={field.value >= 50}
              onClick={() => field.onChange(field.value + 1)}
            >
              <Plus className="size-4" />
            </Button>
          </div>
        </div>
      )}
    />
  );
}

function buyerOf(v: Values) {
  return {
    name: v.name.trim(),
    phone: toE164(v.phone),
    email: v.email || null,
    address: v.address.trim() || null,
    comment: v.comment.trim() || null,
  };
}

function failureKey(status: number | undefined, err: unknown, type: PublicProduct['type']): MsgKey {
  return status === 409 && type === 'consultation' ? 'slotTaken' : errorKey(status, err);
}

function useSubmit(product: PublicProduct, page: PublicPage, onSlotTaken: () => void) {
  const { t, locale } = useT();
  const api = useMemo(() => browserApi(), []);
  // One key per opened sheet: double taps / retries never create two orders (AC-3.1).
  const idemKey = useMemo(() => newIdempotencyKey(), []);
  return async (v: Values, setMethod: (m: Method) => void) => {
    let toastId: string | number | undefined;
    // 503 / network drop: retry with the SAME key (1, 2, 4 s); the server dedupes, so no double order.
    const res = await withRetry(
      () =>
        api
          .POST('/public/checkout', {
            params: { header: { 'Idempotency-Key': idemKey } },
            body: {
              product_id: product.id,
              quantity: v.quantity,
              payment_method: v.method,
              slot_start: v.slot || null,
              buyer: buyerOf(v),
              utm_source: utmSource(),
            },
          })
          .then((r) => ({
            data: r.data,
            status: r.response.status,
            error: r.error,
            retryAfterSec: Number(r.response.headers.get('retry-after')) || undefined,
          }))
          .catch(() => ({ data: undefined, status: undefined, error: undefined })),
      { onRetry: () => (toastId = toast.loading(t('retrying'), { id: toastId })) },
    );
    if (toastId !== undefined) toast.dismiss(toastId);
    if (!res.data) {
      const key = failureKey(res.status, res.error, product.type);
      if (key === 'cardDown') setMethod('kaspi'); // AC-3.6: Stripe down → steer to Kaspi
      if (key === 'slotTaken') onSlotTaken();
      toast.error(t(key), { description: key === 'error' ? problemDetail(res.error) : undefined });
      return;
    }
    const { data } = res;
    if (data.next_action.type === 'redirect') {
      const url = safeHttpsUrl(data.next_action.url);
      if (url) window.location.assign(url);
      return;
    }
    saveOrderContext(data.order_id, {
      ...data.next_action,
      product_title: product.title,
      seller_whatsapp: page.contacts?.whatsapp_phone ?? null,
      handle: page.handle,
      locale,
    });
    window.location.assign(`/o/${data.order_id}?t=${encodeURIComponent(data.access_token)}&lang=${locale}`);
  };
}

export function Checkout({
  product,
  page,
  open,
  onOpenChange,
}: {
  product: PublicProduct;
  page: PublicPage;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const { t } = useT();
  const methods = product.payment_methods as Method[];
  const schema = useMemo(() => makeSchema(product, t), [product, t]);
  const [slotsVersion, setSlotsVersion] = useState(0);
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    mode: 'onTouched',
    defaultValues: {
      name: '',
      phone: '+7 ',
      email: '',
      address: '',
      comment: '',
      quantity: 1,
      method: methods.includes('kaspi') ? 'kaspi' : 'stripe',
      slot: '',
    },
  });
  const { register, control, handleSubmit, formState, watch, setValue } = form;
  const submit = useSubmit(product, page, () => {
    setValue('slot', '');
    setSlotsVersion((n) => n + 1);
  });
  const qty = watch('quantity');
  const total = { ...product.price, amount_minor: product.price.amount_minor * qty };
  const err = formState.errors;

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={product.title}
      description={t('checkoutSub')}
      closeLabel={t('close')}
      theme={{ name: themeOf(page.theme?.preset), style: themeStyle(page) }}
    >
      <form
        noValidate
        onSubmit={handleSubmit((v) => submit(v, (m) => setValue('method', m)))}
        className="flex flex-col gap-4"
      >
        {product.type === 'consultation' && (
          <Controller
            control={control}
            name="slot"
            render={({ field, fieldState }) => (
              <SlotPicker
                productId={product.id}
                value={field.value}
                onChange={field.onChange}
                error={fieldState.error?.message}
                version={slotsVersion}
              />
            )}
          />
        )}
        <Field id="co-name" label={t('name')} error={err.name?.message}>
          <Input
            id="co-name"
            autoComplete="name"
            placeholder={t('namePh')}
            aria-invalid={!!err.name}
            {...register('name')}
          />
        </Field>
        <Field id="co-phone" label={t('phone')} error={err.phone?.message}>
          <Controller
            control={control}
            name="phone"
            render={({ field }) => (
              <Input
                id="co-phone"
                name="phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                placeholder="+7 (7XX) XXX-XX-XX"
                aria-invalid={!!err.phone}
                value={field.value}
                onBlur={field.onBlur}
                onChange={(e) => field.onChange(formatPhone(e.target.value))}
              />
            )}
          />
        </Field>
        {product.type === 'physical' && (
          <>
            <Field id="co-address" label={t('address')} error={err.address?.message}>
              <Textarea
                id="co-address"
                rows={2}
                autoComplete="street-address"
                placeholder={t('addressPh')}
                aria-invalid={!!err.address}
                {...register('address')}
              />
            </Field>
            <QtyStepper control={control} />
          </>
        )}
        {product.type === 'digital' && (
          <Field id="co-email" label={t('email')} error={err.email?.message}>
            <Input
              id="co-email"
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="email@example.com"
              aria-invalid={!!err.email}
              {...register('email')}
            />
          </Field>
        )}
        <Field id="co-comment" label={t('comment')}>
          <Textarea
            id="co-comment"
            rows={2}
            maxLength={500}
            placeholder={t('commentPh')}
            {...register('comment')}
          />
        </Field>
        <MethodPicker control={control} methods={methods} />
        <div className="sticky bottom-0 -mx-1 flex flex-col gap-3 bg-surface px-1 pt-2">
          <div className="flex items-baseline justify-between">
            <span className="text-sm text-muted">{t('total')}</span>
            <span className="tabular text-xl font-bold">{formatMoney(total)}</span>
          </div>
          <Button type="submit" block loading={formState.isSubmitting}>
            {t('submitOrder')}
          </Button>
        </div>
      </form>
    </Sheet>
  );
}
