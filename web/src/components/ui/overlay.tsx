import { X } from 'lucide-react'
import { AlertDialog as AD, Dialog as D, DropdownMenu as DM, Tooltip as T } from 'radix-ui'
import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { Button } from './button'

const overlay = 'fixed inset-0 z-50 bg-black/50 backdrop-blur-sm data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0'
const panel = 'fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 rounded-2xl border bg-popover p-6 shadow-2xl duration-200 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95'

export const Dialog = D.Root
export function DialogContent({ title, description, children, className, wide }: { title: ReactNode; description?: ReactNode; children: ReactNode; className?: string; wide?: boolean }) {
  return (
    <D.Portal>
      <D.Overlay className={overlay} />
      <D.Content className={cn(panel, wide ? 'max-w-3xl' : 'max-w-lg', 'max-h-[90dvh] overflow-y-auto', className)}>
        <D.Title className="text-lg font-semibold tracking-tight">{title}</D.Title>
        {description ? <D.Description className="mt-1 text-sm text-muted-foreground">{description}</D.Description> : <D.Description className="sr-only">{title}</D.Description>}
        <div className="mt-5">{children}</div>
        <D.Close asChild><Button variant="ghost" size="icon-sm" className="absolute right-3 top-3" aria-label="Close"><X /></Button></D.Close>
      </D.Content>
    </D.Portal>
  )
}

/** "Are you sure?" with a dangerous confirm button. */
export function Confirm({ trigger, title, description, action, onConfirm }: { trigger: ReactNode; title: ReactNode; description: ReactNode; action: string; onConfirm: () => void }) {
  return (
    <AD.Root>
      <AD.Trigger asChild>{trigger}</AD.Trigger>
      <AD.Portal>
        <AD.Overlay className={overlay} />
        <AD.Content className={cn(panel, 'max-w-md')}>
          <AD.Title className="text-lg font-semibold">{title}</AD.Title>
          <AD.Description className="mt-2 text-sm text-muted-foreground">{description}</AD.Description>
          <div className="mt-6 flex justify-end gap-2">
            <AD.Cancel asChild><Button variant="ghost">Cancel</Button></AD.Cancel>
            <AD.Action asChild><Button variant="danger" onClick={onConfirm}>{action}</Button></AD.Action>
          </div>
        </AD.Content>
      </AD.Portal>
    </AD.Root>
  )
}

export const Menu = DM.Root
export const MenuTrigger = DM.Trigger
export function MenuContent({ className, align = 'end', ...props }: ComponentProps<typeof DM.Content>) {
  return <DM.Portal><DM.Content align={align} sideOffset={8} className={cn('z-50 min-w-48 overflow-hidden rounded-xl border bg-popover p-1 shadow-xl data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95', className)} {...props} /></DM.Portal>
}
export function MenuItem({ className, ...props }: ComponentProps<typeof DM.Item>) {
  return <DM.Item className={cn('flex cursor-pointer select-none items-center gap-2 rounded-lg px-2.5 py-2 text-sm outline-none data-[highlighted]:bg-muted [&_svg]:size-4 [&_svg]:text-muted-foreground', className)} {...props} />
}
export const MenuSeparator = () => <DM.Separator className="my-1 h-px bg-border" />
export const MenuLabel = ({ children }: { children: ReactNode }) => <DM.Label className="px-2.5 py-1.5 text-xs text-muted-foreground">{children}</DM.Label>

export function Tip({ content, children, side = 'top' }: { content: ReactNode; children: ReactNode; side?: 'top' | 'right' | 'bottom' | 'left' }) {
  return (
    <T.Root delayDuration={200}>
      <T.Trigger asChild>{children}</T.Trigger>
      <T.Portal><T.Content side={side} sideOffset={6} className="z-50 max-w-64 rounded-lg bg-foreground px-2.5 py-1.5 text-xs text-background shadow-lg data-[state=delayed-open]:animate-in data-[state=delayed-open]:fade-in-0">{content}</T.Content></T.Portal>
    </T.Root>
  )
}
export const TipProvider = T.Provider
