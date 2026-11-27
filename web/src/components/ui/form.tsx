import { Switch as S } from 'radix-ui'
import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

const field = 'w-full rounded-xl border border-input bg-background/60 px-3 text-sm shadow-xs outline-none transition placeholder:text-muted-foreground/70 focus:border-primary/60 focus:ring-4 focus:ring-primary/15 disabled:opacity-60'

export function Input({ className, ...props }: ComponentProps<'input'>) { return <input className={cn(field, 'h-10', className)} {...props} /> }
export function Textarea({ className, ...props }: ComponentProps<'textarea'>) { return <textarea className={cn(field, 'min-h-28 resize-y py-2.5 leading-relaxed', className)} {...props} /> }
export function Label({ className, ...props }: ComponentProps<'label'>) { return <label className={cn('mb-1.5 block text-[13px] font-medium text-foreground/90', className)} {...props} /> }
export function Hint({ className, ...props }: ComponentProps<'p'>) { return <p className={cn('mt-1.5 text-xs text-muted-foreground', className)} {...props} /> }

export function Switch({ className, ...props }: ComponentProps<typeof S.Root>) {
  return (
    <S.Root className={cn('peer inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border border-transparent bg-input transition-colors data-[state=checked]:bg-brand disabled:cursor-not-allowed disabled:opacity-50', className)} {...props}>
      <S.Thumb className="pointer-events-none block size-5 translate-x-0.5 rounded-full bg-white shadow-md ring-0 transition-transform duration-200 data-[state=checked]:translate-x-[22px]" />
    </S.Root>
  )
}
