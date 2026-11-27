import { CheckCheck, ExternalLink, Flag, Hash, Inbox, MessageSquareWarning, Timer, Trash2, X } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import { toast } from 'sonner'
import { PageHeader, PersonChip } from '@/components/bits'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Badge, EmptyState, Skeleton } from '@/components/ui/misc'
import { Confirm, Tip } from '@/components/ui/overlay'
import { api, type GuildDetail, type People, type Report } from '@/lib/api'
import { keys, useAction, useReports } from '@/lib/queries'
import { ago, cn } from '@/lib/utils'

const TABS = [{ v: 'open', label: 'Open' }, { v: 'handled', label: 'Handled' }, { v: 'all', label: 'All' }] as const

function ReportCard({ r, people, g }: { r: Report; people: People; g: GuildDetail }) {
  const act = useAction(g.guild.id, (action: string) => api(`/api/guilds/${g.guild.id}/reports/${r.id}/${action}`, { method: 'POST' }), [['guild', g.guild.id, 'reports'], keys.activity(g.guild.id)],
    (_r, action) => toast.success(action === 'delete' ? 'Message deleted' : action === 'timeout' ? `${people[r.author_id]?.name ?? 'They'} can’t talk for an hour` : 'Report dismissed', { description: 'The mod log entry says so too.' }))
  const open = !r.handled_by
  const busy = act.isPending ? act.variables : null
  return (
    <motion.li layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 40, transition: { duration: 0.2 } }} transition={{ type: 'spring', stiffness: 320, damping: 30 }}>
      <Card className={cn('overflow-hidden', !open && 'opacity-80')}>
        <div className="flex">
          <div className={cn('w-1 shrink-0', open ? 'bg-danger' : 'bg-success')} />
          <div className="min-w-0 flex-1 p-5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
              <span className="font-semibold">Report #{r.id}</span>
              {open ? <Badge tone="danger">Open</Badge> : <Badge tone="success"><CheckCheck />{r.outcome}</Badge>}
              <span className="text-muted-foreground">{ago(r.created_at)}</span>
              <a href={r.link} target="_blank" rel="noreferrer" className="ml-auto flex items-center gap-1 text-xs text-muted-foreground hover:text-primary"><ExternalLink className="size-3.5" />Open in Parley</a>
            </div>
            <div className="mt-3 rounded-xl border bg-muted/40 p-3.5">
              <div className="mb-1.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <PersonChip person={people[r.author_id]} id={r.author_id} className="text-foreground" />
                <span className="flex items-center gap-0.5"><Hash className="size-3" />{r.channel_name ?? 'deleted channel'}</span>
              </div>
              <p className="whitespace-pre-wrap break-words text-sm">{r.excerpt || <span className="italic text-muted-foreground">(no text)</span>}</p>
            </div>
            <div className="mt-3 flex items-start gap-2 text-sm">
              <MessageSquareWarning className="mt-0.5 size-4 shrink-0 text-danger" />
              <p><PersonChip person={people[r.reporter_id]} id={r.reporter_id} /> <span className="text-muted-foreground">said:</span> {r.reason}</p>
            </div>
            {open ? (
              <div className="mt-4 flex flex-wrap gap-2">
                <Confirm title="Delete the message?" description="It’s removed from the channel for everyone. This can’t be undone." action="Delete message" onConfirm={() => act.mutate('delete')}
                  trigger={<Button variant="danger-soft" size="sm" loading={busy === 'delete'} disabled={!g.me.manage_messages || !!busy}><Trash2 />Delete message</Button>} />
                <Confirm title={`Time out ${people[r.author_id]?.name ?? 'them'}?`} description="They can read but not talk for an hour." action="Time out 1 hour" onConfirm={() => act.mutate('timeout')}
                  trigger={<Button variant="outline" size="sm" loading={busy === 'timeout'} disabled={!g.me.moderate || !!busy}><Timer />Time out 1 hour</Button>} />
                <Button variant="success-soft" size="sm" loading={busy === 'dismiss'} disabled={!!busy} onClick={() => act.mutate('dismiss')}><X />Dismiss</Button>
              </div>
            ) : (
              <p className="mt-3 text-xs text-muted-foreground">Handled by <PersonChip person={people[r.handled_by!]} id={r.handled_by} className="text-foreground" /> {r.handled_at ? ago(r.handled_at) : ''}</p>
            )}
          </div>
        </div>
      </Card>
    </motion.li>
  )
}

export function Reports({ g }: { g: GuildDetail }) {
  const [tab, setTab] = useState<'open' | 'handled' | 'all'>('open')
  const { data, isLoading } = useReports(g.guild.id, tab)
  return (
    <>
      <PageHeader icon={<Flag />} title="Reports" description="Messages members reported with “Report to mods”. Handle them here or from the mod log; the first moderator to act wins." />
      {!g.settings.log_channel && <div className="mb-4 rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-sm">Members can’t report anything until there’s a mod log channel. Pick one on the Moderation page.</div>}
      <div className="mb-5 inline-flex rounded-xl border bg-muted/50 p-1">
        {TABS.map((t) => (
          <button key={t.v} onClick={() => setTab(t.v)} className={cn('relative rounded-lg px-4 py-1.5 text-sm font-medium transition', tab === t.v ? 'text-foreground' : 'text-muted-foreground hover:text-foreground')}>
            {tab === t.v && <motion.span layoutId="report-tab" className="absolute inset-0 -z-10 rounded-lg bg-card shadow-sm" transition={{ type: 'spring', stiffness: 500, damping: 40 }} />}
            {t.label}{t.v === 'open' && g.counts.open_reports > 0 && <span className="ml-1.5 rounded-full bg-danger px-1.5 text-[11px] text-white tabular">{g.counts.open_reports}</span>}
          </button>
        ))}
      </div>
      {isLoading ? <div className="space-y-3">{Array.from({ length: 3 }, (_, k) => <Skeleton key={k} className="h-48 rounded-2xl" />)}</div>
        : !data?.items.length ? <Card><EmptyState icon={<Inbox />} title={tab === 'open' ? 'All clear' : 'No reports'}>{tab === 'open' ? 'Nothing is waiting for a moderator. 🎉' : 'Reports show up here once members send some.'}</EmptyState></Card>
        : <ul className="space-y-3"><AnimatePresence initial={false}>{data.items.map((r) => <ReportCard key={r.id} r={r} people={data.people} g={g} />)}</AnimatePresence></ul>}
      {(!g.me.manage_messages || !g.me.moderate) && <p className="mt-4 text-xs text-muted-foreground"><Tip content="Parley permissions"><span className="underline decoration-dotted">Some actions are off</span></Tip> because you don’t have Manage Messages or Moderate Members.</p>}
    </>
  )
}
