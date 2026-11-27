import { cva, type VariantProps } from 'class-variance-authority'
import { LoaderCircle } from 'lucide-react'
import { Slot } from 'radix-ui'
import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

export const buttonVariants = cva(
  'relative inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-medium transition-all duration-200 select-none disabled:pointer-events-none disabled:opacity-50 active:scale-[.98] [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary: 'bg-primary text-primary-foreground shadow-[0_1px_0_0_rgb(255_255_255/.2)_inset,0_8px_24px_-8px_var(--glow)] hover:brightness-110',
        brand: 'bg-brand text-white shadow-[0_1px_0_0_rgb(255_255_255/.25)_inset,0_10px_30px_-10px_var(--glow)] hover:brightness-110 hover:shadow-[0_1px_0_0_rgb(255_255_255/.25)_inset,0_14px_40px_-10px_var(--glow)]',
        secondary: 'bg-muted text-foreground hover:bg-accent',
        outline: 'border bg-card/60 hover:bg-muted',
        ghost: 'text-muted-foreground hover:bg-muted hover:text-foreground',
        danger: 'bg-danger text-white hover:brightness-110',
        'danger-soft': 'bg-danger/10 text-danger hover:bg-danger/18',
        'success-soft': 'bg-success/10 text-success hover:bg-success/18',
      },
      size: { sm: 'h-8 px-3 text-[13px] rounded-lg', md: 'h-9 px-4', lg: 'h-11 px-6 text-[15px]', icon: 'size-9', 'icon-sm': 'size-8 rounded-lg' },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
)

export function Button({ className, variant, size, asChild, loading, children, disabled, ...props }: ComponentProps<'button'> & VariantProps<typeof buttonVariants> & { asChild?: boolean; loading?: boolean }) {
  const Comp = asChild ? Slot.Root : 'button'
  return (
    <Comp className={cn(buttonVariants({ variant, size }), className)} disabled={disabled || loading} {...props}>
      {asChild ? children : <>{loading && <LoaderCircle className="animate-spin" />}{children}</>}
    </Comp>
  )
}
