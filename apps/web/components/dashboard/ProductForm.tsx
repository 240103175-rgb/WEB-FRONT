'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMemo } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { useT } from '@/components/locale';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input, Textarea } from '@/components/ui/input';
import type { MsgKey } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { Product, S } from './types';

const TYPES = ['physical', 'digital', 'consultation'] as const;

function makeSchema(t: (k: MsgKey) => string) {
  const httpsOrEmpty = z.union([
    z.literal(''),
    z.string().trim().url(t('httpsOnly')).startsWith('https://', t('httpsOnly')),
  ]);
  return z.object({
    type: z.enum(TYPES),
    title: z.string().trim().min(2, t('required')).max(120),
    description: z.string().max(2000),
    price: z.coerce
      .number({ invalid_type_error: t('required') })
      .int()
      .min(0)
      .max(10_000_000),
    image_url: httpsOrEmpty,
    duration: z.coerce.number().int().min(15).max(240),
    stock: z.union([z.literal(''), z.coerce.number().int().min(0)]),
  });
}
type Values = z.input<ReturnType<typeof makeSchema>>;
type Out = z.output<ReturnType<typeof makeSchema>>;

function defaultsOf(product?: Product): Values {
  if (!product)
    return {
      type: 'physical',
      title: '',
      description: '',
      price: '' as unknown as number,
      image_url: '',
      duration: 60,
      stock: '',
    };
  return {
    type: product.type,
    title: product.title,
    description: product.description ?? '',
    price: product.price.amount_minor / 100,
    image_url: product.image_url ?? '',
    duration: product.duration_minutes ?? 60,
    stock: product.stock ?? '',
  };
}

function toInput(v: Out, product?: Product): S['ProductInput'] {
  return {
    type: v.type,
    title: v.title.trim(),
    description: v.description,
    price: { amount_minor: v.price * 100, currency: 'KZT' }, // integer tiyn
    image_url: v.image_url || null,
    payment_methods: product?.payment_methods ?? ['kaspi', 'stripe'],
    digital_file_key: product?.digital_file_key ?? null,
    duration_minutes: v.type === 'consultation' ? v.duration : null,
    stock: v.type === 'physical' && v.stock !== '' ? v.stock : null,
    active: product?.active ?? true,
  };
}

export function ProductForm({
  product,
  onSubmit,
}: {
  product?: Product;
  onSubmit: (input: S['ProductInput']) => Promise<unknown>;
}) {
  const { t } = useT();
  const schema = useMemo(() => makeSchema(t), [t]);
  const { register, handleSubmit, watch, setValue, formState } = useForm<Values, unknown, Out>({
    resolver: zodResolver(schema),
    defaultValues: defaultsOf(product),
  });
  const type = watch('type');
  const e = formState.errors;

  const submit = handleSubmit((v) => onSubmit(toInput(v, product)));

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      <div role="radiogroup" aria-label={t('productType')} className="grid grid-cols-3 gap-2">
        {TYPES.map((ty) => (
          <button
            key={ty}
            type="button"
            role="radio"
            aria-checked={type === ty}
            disabled={!!product}
            onClick={() => setValue('type', ty)}
            className={cn(
              'min-h-12 rounded-xl border px-2 text-sm font-semibold transition-colors disabled:opacity-60',
              type === ty ? 'border-fg bg-fg text-bg' : 'border-border bg-surface hover:bg-subtle',
            )}
          >
            {t(`type_${ty}` as MsgKey)}
          </button>
        ))}
      </div>
      <Field id="pf-title" label={t('productTitle')} error={e.title?.message}>
        <Input id="pf-title" maxLength={120} aria-invalid={!!e.title} {...register('title')} />
      </Field>
      <Field id="pf-desc" label={t('productDesc')}>
        <Textarea id="pf-desc" rows={3} maxLength={2000} {...register('description')} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field id="pf-price" label={t('priceKzt')} error={e.price?.message}>
          <Input
            id="pf-price"
            type="number"
            inputMode="numeric"
            min={0}
            step={1}
            aria-invalid={!!e.price}
            {...register('price')}
          />
        </Field>
        {type === 'consultation' && (
          <Field id="pf-dur" label={t('duration')} error={e.duration?.message}>
            <Input
              id="pf-dur"
              type="number"
              inputMode="numeric"
              min={15}
              max={240}
              step={15}
              {...register('duration')}
            />
          </Field>
        )}
        {type === 'physical' && (
          <Field id="pf-stock" label={t('stock')} error={e.stock?.message}>
            <Input id="pf-stock" type="number" inputMode="numeric" min={0} {...register('stock')} />
          </Field>
        )}
      </div>
      <Field id="pf-img" label={t('imageUrl')} error={e.image_url?.message}>
        <Input
          id="pf-img"
          type="url"
          inputMode="url"
          placeholder="https://"
          aria-invalid={!!e.image_url}
          {...register('image_url')}
        />
      </Field>
      <Button type="submit" block loading={formState.isSubmitting}>
        {t('save')}
      </Button>
    </form>
  );
}
