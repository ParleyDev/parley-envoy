import { AnimatePresence, animate, motion, useMotionValue, useTransform } from 'motion/react'
import { useEffect, type ReactNode } from 'react'
import type { Activity, People, Person, RoleInfo } from '@/lib/api'
import { describe, TONES } from '@/lib/activity'
import { renderMarkdown, type MentionNames } from '@/lib/markdown'
import { ago, cn, initials } from '@/lib/utils'
import { Button } from './ui/button'
import { Avatar, Badge } from './ui/misc'
import { Tip } from './ui/overlay'
import logo from '@/logo.svg'

export function Logo({ className, text = true }: { className?: string; text?: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <img src={logo} alt="" className="size-8 rounded-[10px] shadow-[0_6px_20px_-6px_var(--glow)]" />
      {text && <span className="text-[17px] font-semibold tracking-tight">Envoy</span>}
    </span>
  )
}

export function ServerIcon({ name, src, className }: { name: string; src?: string | null; className?: string }) {
  return src
    ? <img src={src} alt="" className={cn('size-10 shrink-0 rounded-xl object-cover ring-1 ring-border', className)} />
    : <span className={cn('grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-primary/80 to-info/80 text-sm font-semibold text-white ring-1 ring-white/10', className)}>{initials(name)}</span>
}

export function PageHeader({ title, description, icon, actions }: { title: string; description?: ReactNode; icon?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="flex items-start gap-3.5">
        {icon && <div className="mt-0.5 grid size-11 shrink-0 place-items-center rounded-2xl bg-brand text-white shadow-[0_10px_30px_-10px_var(--glow)] [&_svg]:size-5">{icon}</div>}
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-[28px]">{title}</h1>
          {description && <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{description}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  )
}

export function PersonChip({ person, id, className }: { person?: Person; id?: string | null; className?: string }) {
  const name = person?.name ?? (id ? 'Unknown user' : 'Envoy')
  return (
    <span className={cn('inline-flex min-w-0 items-center gap-1.5 align-middle', className)}>
      <Avatar src={person?.avatar_url} name={name} className="size-5" />
      <span className={cn('truncate font-medium', person?.left && 'text-muted-foreground')}>{name}</span>
    </span>
  )
}

export function RoleChip({ role, className }: { role: Pick<RoleInfo, 'name' | 'color'>; className?: string }) {
  const color = role.color ?? 'var(--muted-foreground)'
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full border bg-background/60 px-2 py-0.5 text-xs font-medium', className)}>
      <span className="size-2.5 rounded-full" style={{ background: color, boxShadow: `0 0 8px ${role.color ?? 'transparent'}` }} />
      {role.name}
    </span>
  )
}

/** A number that rolls to its new value. */
export function CountUp({ value, className }: { value: number; className?: string }) {
  const mv = useMotionValue(0)
  const text = useTransform(mv, (v) => Math.round(v).toLocaleString())
  useEffect(() => { const c = animate(mv, value, { duration: 0.9, ease: [0.16, 1, 0.3, 1] }); return () => c.stop() }, [mv, value])
  return <motion.span className={cn('tabular', className)}>{text}</motion.span>
}

export function LiveBadge({ connected }: { connected: boolean }) {
  return (
    <Tip content={connected ? 'New activity appears here as it happens.' : 'Reconnecting…'}>
      <span className={cn('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium', connected ? 'border-success/30 bg-success/10 text-success' : 'text-muted-foreground')}>
        <span className="relative flex size-2">
          {connected && <span className="absolute inline-flex size-full animate-ping-slow rounded-full bg-success opacity-70" />}
          <span className={cn('relative inline-flex size-2 rounded-full', connected ? 'bg-success' : 'bg-muted-foreground')} />
        </span>
        {connected ? 'Live' : 'Offline'}
      </span>
    </Tip>
  )
}

/** One line of activity, with its icon, sentence and time. */
export function ActivityRow({ a, people, compact }: { a: Activity; people: People; compact?: boolean }) {
  const d = describe(a, people)
  const Icon = d.icon
  const face = people[a.target_id ?? ''] ?? people[a.actor_id ?? '']
  return (
    <motion.li layout initial={{ opacity: 0, y: -8, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0 }} transition={{ type: 'spring', stiffness: 400, damping: 32 }}
      className={cn('group flex items-center gap-3 rounded-xl px-3 transition-colors hover:bg-muted/60', compact ? 'py-2' : 'py-2.5')}>
      <span className={cn('grid size-8 shrink-0 place-items-center rounded-lg ring-1 [&_svg]:size-4', TONES[d.tone])}><Icon /></span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm">{d.sentence}</p>
        {!compact && <p className="text-xs text-muted-foreground">{d.label}</p>}
      </div>
      {face && !compact && <Avatar src={face.avatar_url} name={face.name} className="size-6 opacity-80 max-sm:hidden" />}
      <time className="shrink-0 text-xs text-muted-foreground tabular" dateTime={new Date(a.created_at).toISOString()} title={new Date(a.created_at).toLocaleString()}>{ago(a.created_at)}</time>
    </motion.li>
  )
}

/** How a message from Envoy will look in Parley. */
export function MessagePreview({ bot, content, names, embed, children }: { bot: { name: string; avatar_url: string | null }; content?: string; names?: MentionNames; embed?: { title: string; description?: string; color?: string }; children?: ReactNode }) {
  return (
    <div className="rounded-xl border bg-background/70 p-4">
      <div className="flex gap-3">
        <Avatar src={bot.avatar_url} name={bot.name} className="size-10" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="font-semibold">{bot.name}</span>
            <Badge tone="primary" className="rounded px-1.5 py-0 text-[10px] uppercase tracking-wide">App</Badge>
            <span className="text-xs text-muted-foreground">Today at {new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span>
          </div>
          {content && <div className="mt-1 break-words text-[15px] leading-relaxed">{renderMarkdown(content, names)}</div>}
          {embed && (
            <div className="mt-2 max-w-md rounded-lg border-l-4 bg-muted/60 p-3" style={{ borderLeftColor: embed.color ?? 'var(--primary)' }}>
              <p className="font-semibold">{embed.title || 'Untitled'}</p>
              {embed.description && <p className="mt-1 text-sm text-muted-foreground">{renderMarkdown(embed.description, names)}</p>}
            </div>
          )}
          {children}
        </div>
      </div>
    </div>
  )
}

/** "You have unsaved changes": slides up while a form differs from what's saved. */
export function SaveBar({ show, saving, onSave, onReset }: { show: boolean; saving?: boolean; onSave: () => void; onReset: () => void }) {
  return (
    <AnimatePresence>
      {show && (
        <motion.div initial={{ y: 80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 80, opacity: 0 }} transition={{ type: 'spring', stiffness: 380, damping: 30 }}
          className="fixed inset-x-4 bottom-4 z-40 mx-auto flex max-w-xl items-center gap-3 rounded-2xl border glass p-2.5 pl-4 shadow-2xl lg:left-[calc(16rem+1rem)]">
          <span className="relative flex size-2"><span className="absolute inline-flex size-full animate-ping-slow rounded-full bg-warning" /><span className="relative size-2 rounded-full bg-warning" /></span>
          <p className="flex-1 text-sm font-medium">You have unsaved changes</p>
          <Button variant="ghost" size="sm" onClick={onReset}>Reset</Button>
          <Button variant="brand" size="sm" loading={saving} onClick={onSave}>Save changes</Button>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

export function Stagger({ children, className }: { children: ReactNode; className?: string }) {
  return <motion.div className={className} initial="hidden" animate="show" variants={{ show: { transition: { staggerChildren: 0.05 } } }}>{children}</motion.div>
}
export function Rise({ children, className }: { children: ReactNode; className?: string }) {
  return <motion.div className={className} variants={{ hidden: { opacity: 0, y: 12 }, show: { opacity: 1, y: 0, transition: { type: 'spring', stiffness: 300, damping: 30 } } }}>{children}</motion.div>
}
