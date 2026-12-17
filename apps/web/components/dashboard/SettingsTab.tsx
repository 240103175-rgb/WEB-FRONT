'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import { Check, Loader2, X } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Controller, useForm, type UseFormReturn } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { useT } from '@/components/locale';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Input, Textarea } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { API_URL } from '@/lib/api';
import type { MsgKey } from '@/lib/i18n';
import { formatPhone, KZ_MOBILE_RE, nationalDigits, toE164 } from '@/lib/phone';
import { cn, safeHttpsUrl, THEME_PRESET, themeOf, type ThemeName } from '@/lib/utils';
import { AiDraft } from './AiDraft';
import type { Api, Page } from './types';

const HANDLE_RE = /^[a-z0-9_.]{3,30}$/;
const ACCENTS = ['#111827', '#0e8a6e', '#2563eb', '#c2410c', '#be185d', '#7c3aed'];
const THEMES: { id: ThemeName; swatch: string }[] = [
  { id: 'light', swatch: 'bg-white' },
  { id: 'dark', swatch: 'bg-[#151517]' },
  { id: 'sand', swatch: 'bg-[#efe7da]' },
];

function makeSchema(t: (k: MsgKey) => string) {
  const https = z.union([
    z.literal(''),
    z
      .string()
      .trim()
      .refine((v) => safeHttpsUrl(v) !== null, t('httpsOnly')),
  ]);
  const phone = z
    .string()
    .refine((v) => nationalDigits(v) === '' || KZ_MOBILE_RE.test(toE164(v)), t('errPhone'));
  const username = z
    .string()
    .trim()
    .regex(/^@?[A-Za-z0-9_.]{0,32}$/, t('required'));
  return z.object({
    handle: z.string().trim().toLowerCase().regex(HANDLE_RE, t('handleInvalid')),
    title: z.string().trim().min(1, t('required')).max(60),
    bio: z.string().max(150),
    avatar_url: https,
    published: z.boolean(),
    kaspi_link: https,
    kaspi_qr: https,
    kaspi_name: z.string().max(80),
    whatsapp: phone,
    kaspi_gold: phone,
    telegram: username,
    instagram: username,
    theme: z.enum(['light', 'dark', 'sand']),
    accent: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  });
}
type SettingsValues = z.infer<ReturnType<typeof makeSchema>>;

/** KZ phone with the +7 (7XX) XXX-XX-XX mask. */
function PhoneInput({
  control,
  name,
  id,
}: {
  control: UseFormReturn<SettingsValues>['control'];
  name: 'whatsapp' | 'kaspi_gold';
  id: string;
}) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <Input
          id={id}
          type="tel"
          inputMode="tel"
          value={field.value}
          onBlur={field.onBlur}
          onChange={(ev) => field.onChange(formatPhone(ev.target.value))}
        />
      )}
    />
  );
}

function kaspiValues(p: Page) {
  return {
    kaspi_link: p.kaspi?.pay_link ?? '',
    kaspi_qr: p.kaspi?.qr_image_url ?? '',
    kaspi_name: p.kaspi?.recipient_name ?? '',
    kaspi_gold: p.kaspi?.gold_phone ? formatPhone(p.kaspi.gold_phone) : '+7 ',
  };
}

function contactValues(p: Page) {
  const c = p.contacts;
  return {
    whatsapp: c?.whatsapp_phone ? formatPhone(c.whatsapp_phone) : '+7 ',
    telegram: c?.telegram_username ?? '',
    instagram: c?.instagram_username ?? '',
  };
}

function valuesOf(p: Page): SettingsValues {
  return {
    handle: p.handle ?? '',
    title: p.title ?? '',
    bio: p.bio ?? '',
    avatar_url: p.avatar_url ?? '',
    published: p.published ?? false,
    ...kaspiValues(p),
    ...contactValues(p),
    theme: themeOf(p.theme?.preset),
    accent: p.theme?.accent_color ?? '#111827',
  };
}

const strip = (u: string) => u.trim().replace(/^@/, '') || null;

/** Form values → the Page fields they map to (used for both PATCH and the live preview). */
function applySettings(p: Page, v: SettingsValues): Page {
  return {
    ...p,
    handle: v.handle.trim().toLowerCase(),
    title: v.title,
    bio: v.bio,
    avatar_url: v.avatar_url || null,
    published: v.published,
    kaspi: {
      ...p.kaspi,
      enabled: !!(v.kaspi_link || v.kaspi_qr || nationalDigits(v.kaspi_gold)),
      pay_link: v.kaspi_link || null,
      qr_image_url: v.kaspi_qr || null,
      recipient_name: v.kaspi_name || null,
      gold_phone: nationalDigits(v.kaspi_gold) ? toE164(v.kaspi_gold) : null,
    },
    contacts: {
      whatsapp_phone: nationalDigits(v.whatsapp) ? toE164(v.whatsapp) : null,
      telegram_username: strip(v.telegram),
      instagram_username: strip(v.instagram),
    },
    theme: { preset: THEME_PRESET[v.theme], accent_color: v.accent },
  };
}

/** Debounced username check against the public page endpoint (the API still enforces uniqueness on save). */
function useHandleStatus(handle: string, own: string): 'idle' | 'checking' | 'free' | 'taken' {
  const [state, setState] = useState<'idle' | 'checking' | 'free' | 'taken'>('idle');
  useEffect(() => {
    const h = handle.trim().toLowerCase();
    if (h === own || !HANDLE_RE.test(h)) return setState('idle');
    setState('checking');
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      fetch(`${API_URL}/v1/public/pages/${encodeURIComponent(h)}`, { signal: ctrl.signal })
        .then((r) => setState(r.status === 404 ? 'free' : 'taken'))
        .catch(() => setState('idle'));
    }, 400);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [handle, own]);
  return state;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="flex flex-col gap-4 p-4 sm:p-5">
      <h3 className="font-semibold">{title}</h3>
      {children}
    </Card>
  );
}

function HandleHint({ status }: { status: ReturnType<typeof useHandleStatus> }) {
  const { t } = useT();
  if (status === 'checking')
    return (
      <span className="inline-flex items-center gap-1 text-muted">
        <Loader2 className="size-3.5 animate-spin" />…
      </span>
    );
  if (status === 'free')
    return (
      <span className="inline-flex items-center gap-1 text-success">
        <Check className="size-3.5" />
        {t('handleFree')}
      </span>
    );
  if (status === 'taken')
    return (
      <span className="inline-flex items-center gap-1 text-danger">
        <X className="size-3.5" />
        {t('handleTaken')}
      </span>
    );
  return <>{t('handleHint')}</>;
}

function DesignSection({ form }: { form: UseFormReturn<SettingsValues> }) {
  const { t } = useT();
  const { control } = form;
  return (
    <Section title={t('designSection')}>
      <Controller
        control={control}
        name="theme"
        render={({ field }) => (
          <div role="radiogroup" aria-label={t('designSection')} className="grid grid-cols-3 gap-2">
            {THEMES.map((th) => (
              <button
                key={th.id}
                type="button"
                role="radio"
                aria-checked={field.value === th.id}
                onClick={() => field.onChange(th.id)}
                className={cn(
                  'flex flex-col items-center gap-2 rounded-xl border p-3 text-xs font-semibold',
                  field.value === th.id ? 'border-fg ring-1 ring-fg' : 'border-border',
                )}
              >
                <span className={cn('h-10 w-full rounded-lg border border-border', th.swatch)} />
                {t(`theme_${th.id}` as MsgKey)}
              </button>
            ))}
          </div>
        )}
      />
      <Controller
        control={control}
        name="accent"
        render={({ field }) => (
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">{t('accent')}</span>
            <div className="flex flex-wrap items-center gap-2">
              {ACCENTS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={c}
                  aria-pressed={field.value === c}
                  onClick={() => field.onChange(c)}
                  className={cn(
                    'size-11 rounded-full border-2',
                    field.value === c ? 'border-fg' : 'border-transparent',
                  )}
                  style={{ background: c }}
                />
              ))}
              <input
                type="color"
                aria-label={t('accent')}
                value={field.value}
                onChange={(e) => field.onChange(e.target.value)}
                className="size-11 cursor-pointer rounded-full border border-border bg-transparent"
              />
            </div>
          </div>
        )}
      />
    </Section>
  );
}

export function SettingsTab({
  api,
  page,
  onDraft,
  onSaved,
}: {
  api: Api;
  page: Page;
  onDraft: (p: Page) => void;
  onSaved: (p: Page) => void;
}) {
  const { t } = useT();
  const schema = useMemo(() => makeSchema(t), [t]);
  const form = useForm<SettingsValues>({
    resolver: zodResolver(schema),
    mode: 'onTouched',
    defaultValues: valuesOf(page),
  });
  const { register, control, handleSubmit, watch, formState, setError, setValue } = form;
  const e = formState.errors;
  const handleStatus = useHandleStatus(watch('handle'), page.handle ?? '');
  const bioLen = watch('bio').length;

  // Live preview: every keystroke updates the phone frame (no save needed).
  useEffect(() => {
    const sub = watch((v) => onDraft(applySettings(page, { ...valuesOf(page), ...(v as SettingsValues) })));
    return () => sub.unsubscribe();
  }, [watch, page, onDraft]);

  const submit = handleSubmit(async (v) => {
    const next = applySettings(page, v);
    const res = await api.PATCH('/me/page', {
      body: {
        handle: next.handle,
        title: next.title,
        bio: next.bio,
        avatar_url: next.avatar_url,
        published: next.published,
        kaspi: next.kaspi,
        contacts: next.contacts,
        theme: next.theme,
      },
    });
    if (res.response.status === 409) return setError('handle', { message: t('handleTaken') });
    if (!res.data) return void toast.error(t('error'));
    onSaved(res.data);
    toast.success(t('saved'));
  });

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      <AiDraft api={api} onBio={(bio) => setValue('bio', bio, { shouldDirty: true })} />
      <Section title={t('tabSettings')}>
        <Controller
          control={control}
          name="published"
          render={({ field }) => (
            <label className="flex min-h-12 items-center justify-between gap-3">
              <span>
                <span className="block font-medium">{t('publish')}</span>
                <span className="block text-sm text-muted">{t('publishedHint')}</span>
              </span>
              <Switch checked={field.value} onCheckedChange={field.onChange} />
            </label>
          )}
        />
        <Field
          id="st-handle"
          label={t('handle')}
          error={e.handle?.message}
          hint={<HandleHint status={handleStatus} />}
        >
          <div className="flex items-center rounded-xl border border-border bg-surface focus-within:border-fg">
            <span className="pl-4 text-muted">silteme.kz/@</span>
            <Input
              id="st-handle"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              className="border-0 pl-0.5 focus:border-0"
              aria-invalid={!!e.handle}
              {...register('handle')}
            />
          </div>
        </Field>
        <Field id="st-title" label={t('pageTitle')} error={e.title?.message}>
          <Input id="st-title" maxLength={60} {...register('title')} />
        </Field>
        <Field
          id="st-bio"
          label={t('bio')}
          hint={<span className="tabular">{bioLen}/150</span>}
          error={e.bio?.message}
        >
          <Textarea id="st-bio" rows={3} maxLength={150} {...register('bio')} />
        </Field>
        <Field id="st-avatar" label={t('avatarUrl')} error={e.avatar_url?.message}>
          <Input
            id="st-avatar"
            type="url"
            inputMode="url"
            placeholder="https://"
            {...register('avatar_url')}
          />
        </Field>
      </Section>
      <Section title={t('kaspiSection')}>
        <Field id="st-kaspi" label={t('kaspiLink')} error={e.kaspi_link?.message}>
          <Input
            id="st-kaspi"
            type="url"
            inputMode="url"
            placeholder="https://pay.kaspi.kz/…"
            {...register('kaspi_link')}
          />
        </Field>
        <Field id="st-kqr" label={t('kaspiQrUrl')} error={e.kaspi_qr?.message}>
          <Input id="st-kqr" type="url" inputMode="url" placeholder="https://" {...register('kaspi_qr')} />
        </Field>
        <Field id="st-kname" label={t('kaspiRecipient')}>
          <Input id="st-kname" maxLength={80} placeholder="Аружан Б." {...register('kaspi_name')} />
        </Field>
        <Field id="st-gold" label={t('kaspiGold')} hint={t('kaspiGoldHint')} error={e.kaspi_gold?.message}>
          <PhoneInput control={control} name="kaspi_gold" id="st-gold" />
        </Field>
      </Section>
      <Section title={t('contactsSection')}>
        <Field id="st-wa" label={t('whatsapp')} hint={t('whatsappHint')} error={e.whatsapp?.message}>
          <PhoneInput control={control} name="whatsapp" id="st-wa" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="st-tg" label={t('telegram')} error={e.telegram?.message}>
            <Input id="st-tg" autoCapitalize="none" placeholder="@username" {...register('telegram')} />
          </Field>
          <Field id="st-ig" label={t('instagram')} error={e.instagram?.message}>
            <Input id="st-ig" autoCapitalize="none" placeholder="@username" {...register('instagram')} />
          </Field>
        </div>
      </Section>
      <DesignSection form={form} />
      <div className="sticky bottom-0 z-10 -mx-4 border-t border-border bg-bg/90 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0">
        <Button type="submit" block loading={formState.isSubmitting} disabled={handleStatus === 'taken'}>
          {t('save')}
        </Button>
      </div>
    </form>
  );
}
