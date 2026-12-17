import { forwardRef, type InputHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

const base =
  'w-full rounded-xl border border-border bg-surface px-4 text-[16px] text-fg placeholder:text-muted transition-colors focus:border-fg focus:outline-none aria-[invalid=true]:border-danger disabled:opacity-60';

// 16px font prevents iOS zoom-on-focus inside in-app browsers.
export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input ref={ref} className={cn(base, 'min-h-12', className)} {...props} />
  ),
);
Input.displayName = 'Input';

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => <textarea ref={ref} className={cn(base, 'py-3', className)} {...props} />,
);
Textarea.displayName = 'Textarea';
