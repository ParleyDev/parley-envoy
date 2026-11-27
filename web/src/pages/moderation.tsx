import { History, ScrollText, Shield, Terminal } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import { useState } from 'react'
import { toast } from 'sonner'
import { ActivityRow, LiveBadge, PageHeader } from '@/components/bits'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { Hint, Label } from '@/components/ui/form'
import { EmptyState, Kbd, Skeleton } from '@/components/ui/misc'
import { ChannelSelect } from '@/components/ui/select'
import { KINDS, MOD_KINDS, TONES } from '@/lib/activity'
import type { GuildDetail } from '@/lib/api'
import { useActivity, useSaveSettings } from '@/lib/queries'
import { cn } from '@/lib/utils'

const COMMANDS = [
  ['/warn', 'Warn someone; it goes on their record in Parley'],
  ['/warnings', 'See and clear someone’s warnings'],
  ['/timeout', 'Mute someone for a while, or lift it'],
  ['/kick', 'Remove someone (they can rejoin)'],
  ['/ban', 'Ban someone, optionally deleting their last day of messages'],
]

export function Moderation({ g, live }: { g: GuildDetail; live: boolean }) {
  const save = useSaveSettings(g.guild.id)
  const [filter, setFilter] = useState<string | null>(null)
  const { data, isLoading } = useActivity(g.guild.id, filter ?? MOD_KINDS.join(','))
  const setLog = (v: string | null) => save.mutate({ log_channel: v }, { onSuccess: () => toast.success(v ? 'Mod log channel saved' : 'Mod log turned off') })
  return (
    <>
      <PageHeader icon={<Shield />} title="Moderation" description="Where Envoy logs what moderators do, and the history of it." actions={<LiveBadge connected={live} />} />
      <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
        <Card className="overflow-hidden">
          <CardHeader icon={<History />} title="History" description="Moderator actions and reports, newest first." />
          <div className="flex flex-wrap gap-1.5 px-5 pt-4">
            <button onClick={() => setFilter(null)} className={cn('rounded-full border px-3 py-1 text-xs font-medium transition', !filter ? 'border-primary/40 bg-primary/10 text-primary' : 'text-muted-foreground hover:text-foreground')}>All</button>
            {MOD_KINDS.map((k) => {
              const K = KINDS[k]!
              return <button key={k} onClick={() => setFilter(filter === k ? null : k)} className={cn('flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition', filter === k ? cn('ring-1', TONES[K.tone]) : 'text-muted-foreground hover:text-foreground')}><K.icon className="size-3.5" />{K.label}</button>
            })}
          </div>
          <div className="p-2 pt-3">
            {isLoading ? <div className="space-y-2 p-3">{Array.from({ length: 6 }, (_, k) => <Skeleton key={k} className="h-12" />)}</div>
              : !data?.items.length ? <EmptyState icon={<Shield />} title="Nothing yet">When moderators use Envoy’s commands or handle reports, it’s listed here.</EmptyState>
              : <ul><AnimatePresence initial={false}>{data.items.map((a) => <ActivityRow key={a.id} a={a} people={data.people} />)}</AnimatePresence></ul>}
          </div>
        </Card>
        <div className="space-y-4">
          <Card>
            <CardHeader icon={<ScrollText />} title="Mod log channel" description="Reports and actions are posted here, with buttons to handle reports." />
            <CardBody>
              <Label htmlFor="log-channel">Channel</Label>
              <ChannelSelect id="log-channel" value={g.settings.log_channel} onChange={setLog} channels={g.channels} categories={g.categories} none="Off: don’t log" />
              <Hint>Pick a channel only moderators can see. Reports need a mod log.</Hint>
            </CardBody>
          </Card>
          <Card>
            <CardHeader icon={<Terminal />} title="Commands" description="Moderators use these in Parley." />
            <CardBody className="space-y-2.5">
              {COMMANDS.map(([c, t]) => <div key={c} className="flex items-start gap-3 text-sm"><Kbd className="h-6 px-2 text-[11px] text-foreground">{c}</Kbd><span className="text-muted-foreground">{t}</span></div>)}
              <p className="pt-2 text-xs text-muted-foreground">Envoy checks the moderator outranks the person first, and records the reason in Parley’s audit log.</p>
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  )
}
