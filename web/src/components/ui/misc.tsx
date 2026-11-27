import { Avatar as A } from 'radix-ui'
import type { ComponentProps, ReactNode } from 'react'
import { cn, initials } from '@/lib/utils'

export function Badge({ className, tone = 'muted', ...props }: ComponentProps<'span'> & { tone?: 'muted' | 'primary' | 'success' | 'warning' | 'danger' | 'info' }) {
  const tones = { muted: 'bg-muted text-muted-foreground', primary: 'bg-primary/12 text-primary', success: 'bg-success/12 text-success', warning: 'bg-warning/15 text-warning', danger: 'bg-danger/12 text-danger', info: 'bg-info/12 text-info' }
  return <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium [&_svg]:size-3', tones[tone], className)} {...props} />
}

export function Avatar({ src, name, className }: { src?: string | null; name: string; className?: string }) {
  return (
    <A.Root className={cn('relative inline-flex size-8 shrink-0 overflow-hidden rounded-full bg-muted ring-1 ring-border', className)}>
      {src && <A.Image src={src} alt="" className="size-full object-cover" />}
      <A.Fallback delayMs={src ? 400 : 0} className="grid size-full place-items-center bg-gradient-to-br from-primary/30 to-info/30 text-[11px] font-semibold text-foreground/80">{initials(name)}</A.Fallback>
    </A.Root>
  )
}

export const Skeleton = ({ className }: { className?: string }) => <div className={cn('skeleton rounded-lg', className)} />

export const Kbd = ({ children, className }: { children: ReactNode; className?: string }) => (
  <kbd className={cn('inline-flex h-5 min-w-5 items-center justify-center rounded-md border bg-muted px-1.5 font-mono text-[10px] font-medium text-muted-foreground', className)}>{children}</kbd>
)

export function EmptyState({ icon, title, children, action }: { icon: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <div className="relative mb-4">
        <div className="absolute inset-0 -z-10 rounded-full bg-primary/25 blur-2xl" />
        <div className="grid size-14 place-items-center rounded-2xl border bg-card text-primary shadow-sm [&_svg]:size-6">{icon}</div>
      </div>
      <h3 className="font-semibold">{title}</h3>
      {children && <p className="mt-1 max-w-sm text-sm text-muted-foreground">{children}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}
