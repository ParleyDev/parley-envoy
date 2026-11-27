import { AlarmClock, Hash, X } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { PageHeader, PersonChip } from '@/components/bits'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState, Kbd, Skeleton } from '@/components/ui/misc'
import { Confirm } from '@/components/ui/overlay'
import { api, type GuildDetail } from '@/lib/api'
import { keys, useAction, useReminders } from '@/lib/queries'
import { cn } from '@/lib/utils'

/** "in 2h 05m", ticking. */
function Countdown({ at }: { at: number }) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t) }, [])
  const s = Math.max(0, Math.round((at - now) / 1000))
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60
  const text = s === 0 ? 'any moment' : d ? `${d}d ${h}h` : h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m ${String(sec).padStart(2, '0')}s`
  return <span className={cn('font-mono text-sm font-medium tabular', s < 3600 ? 'text-warning' : 'text-foreground')}>{text}</span>
}

export function Reminders({ g }: { g: GuildDetail }) {
  const { data, isLoading } = useReminders(g.guild.id)
  const cancel = useAction(g.guild.id, (id: number) => api(`/api/guilds/${g.guild.id}/reminders/${id}`, { method: 'DELETE' }), [keys.reminders(g.guild.id)], () => toast.success('Reminder cancelled'))
  return (
    <>
      <PageHeader icon={<AlarmClock />} title="Reminders" description={<>What Envoy has been asked to remind people about. Anyone can set one with <Kbd className="h-5 text-foreground">/remind</Kbd>.</>} />
      {isLoading ? <div className="space-y-2">{Array.from({ length: 4 }, (_, k) => <Skeleton key={k} className="h-16 rounded-2xl" />)}</div>
        : !data?.items.length ? <Card><EmptyState icon={<AlarmClock />} title="Nothing waiting">Try <span className="font-mono">/remind in:2h about:stretch</span> in Parley.</EmptyState></Card>
        : (
          <Card className="overflow-hidden">
            <ul className="divide-y">
              <AnimatePresence initial={false}>
                {data.items.map((r) => (
                  <motion.li key={r.id} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, height: 0 }} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4">
                    <div className="w-28 shrink-0"><Countdown at={r.due_at} /><p className="text-xs text-muted-foreground">{new Date(r.due_at).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })}</p></div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm">{r.text}</p>
                      <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground"><PersonChip person={data.people[r.user_id]} id={r.user_id} /><span className="flex items-center"><Hash className="size-3" />{r.channel_name ?? 'a DM'}</span></p>
                    </div>
                    <Confirm title="Cancel this reminder?" description="Envoy won’t send it. The person isn’t told." action="Cancel reminder" onConfirm={() => cancel.mutate(r.id)}
                      trigger={<Button variant="ghost" size="sm" className="hover:text-danger"><X />Cancel</Button>} />
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          </Card>
        )}
    </>
  )
}
