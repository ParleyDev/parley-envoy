import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/utils'

export function Card({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('ring-brand rounded-2xl border bg-card text-card-foreground shadow-[0_1px_2px_rgb(0_0_0/.04),0_8px_24px_-12px_rgb(0_0_0/.12)] dark:shadow-[0_1px_0_rgb(255_255_255/.03)_inset,0_10px_30px_-15px_rgb(0_0_0/.6)]', className)} {...props} />
}

export function CardHeader({ title, description, icon, action, className }: { title: ReactNode; description?: ReactNode; icon?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex items-start gap-3 p-5 pb-0', className)}>
      {icon && <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary ring-1 ring-primary/20 [&_svg]:size-[18px]">{icon}</div>}
      <div className="min-w-0 flex-1">
        <h3 className="font-semibold leading-tight tracking-tight">{title}</h3>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {action}
    </div>
  )
}

export function CardBody({ className, ...props }: ComponentProps<'div'>) { return <div className={cn('p-5', className)} {...props} /> }
