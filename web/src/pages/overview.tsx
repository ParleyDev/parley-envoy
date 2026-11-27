import { Activity as ActivityIcon, ArrowRight, Check, Flag, Gavel, LayoutDashboard, Radio, Tags, Users } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import { useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ActivityRow, CountUp, LiveBadge, PageHeader, Rise, Stagger } from '@/components/bits'
import { Card, CardHeader } from '@/components/ui/card'
import { EmptyState, Skeleton } from '@/components/ui/misc'
import { KINDS } from '@/lib/activity'
import type { GuildDetail } from '@/lib/api'
import { useActivity, useStats } from '@/lib/queries'
import { cn } from '@/lib/utils'

const SERIES = [
  { key: 'members', label: 'Members', color: 'var(--success)' },
  { key: 'moderation', label: 'Moderation', color: 'var(--warning)' },
  { key: 'reports', label: 'Reports', color: 'var(--danger)' },
  { key: 'community', label: 'Community', color: 'var(--primary)' },
] as const

const sum = (counts: Record<string, number>, kinds: string[]) => kinds.reduce((n, k) => n + (counts[k] ?? 0), 0)
const kindsIn = (group: string) => Object.entries(KINDS).filter(([, v]) => v.group === group).map(([k]) => k)

function Sparkline({ data, color }: { data: number[]; color: string }) {
  const id = `spark-${color.replace(/\W/g, '')}`
  return (
    <ResponsiveContainer width="100%" height={44}>
      <AreaChart data={data.map((v, i) => ({ i, v }))} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
        <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity={0.35} /><stop offset="100%" stopColor={color} stopOpacity={0} /></linearGradient></defs>
        <Area type="monotone" dataKey="v" stroke={color} strokeWidth={2} fill={`url(#${id})`} isAnimationActive />
      </AreaChart>
    </ResponsiveContainer>
  )
}

function Stat({ label, value, sub, icon, color, spark, to }: { label: string; value: number; sub: ReactNode; icon: ReactNode; color: string; spark: number[]; to?: string }) {
  const body = (
    <Card className="h-full overflow-hidden p-5 transition hover:-translate-y-0.5">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">{label}</p>
        <span className="grid size-8 place-items-center rounded-lg [&_svg]:size-4" style={{ color, background: `color-mix(in oklch, ${color} 14%, transparent)` }}>{icon}</span>
      </div>
      <p className="mt-2 text-3xl font-semibold tracking-tight"><CountUp value={value} /></p>
      <p className="mt-0.5 truncate text-xs text-muted-foreground">{sub}</p>
      <div className="-mx-5 -mb-5 mt-3"><Sparkline data={spark} color={color} /></div>
    </Card>
  )
  return to ? <Link to={to} className="block rounded-2xl">{body}</Link> : body
}

function ChartTip({ active, payload, label }: { active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string }) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-xl border bg-popover/95 px-3 py-2 text-xs shadow-xl backdrop-blur">
      <p className="mb-1 font-medium">{new Date(label!).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}</p>
      {payload.map((p) => <p key={p.name} className="flex items-center gap-2"><span className="size-2 rounded-full" style={{ background: p.color }} /><span className="flex-1 text-muted-foreground">{p.name}</span><span className="font-medium tabular">{p.value}</span></p>)}
    </div>
  )
}

function Checklist({ g }: { g: GuildDetail }) {
  const steps = [
    { done: !!g.settings.log_channel, label: 'Pick a mod log channel', to: 'moderation' },
    { done: !!g.settings.welcome_channel, label: 'Turn on welcomes', to: 'welcome' },
    { done: g.counts.tags > 0, label: 'Write a saved reply', to: 'tags?new=1' },
    { done: g.counts.role_menus > 0, label: 'Post a role menu', to: 'role-menus?new=1' },
    { done: g.counts.role_menus > 0 && g.blocked_roles.length === 0, label: 'Envoy’s role sits above its menu roles', to: 'role-menus' },
  ]
  const done = steps.filter((s) => s.done).length
  const pct = done / steps.length
  if (done === steps.length) return null
  return (
    <Card className="mb-4 overflow-hidden">
      <div className="flex flex-col gap-4 p-5 md:flex-row md:items-center">
        <div className="flex items-center gap-4 md:w-64 md:shrink-0">
          <div className="relative size-14 shrink-0">
            <svg viewBox="0 0 36 36" className="size-14 -rotate-90"><circle cx="18" cy="18" r="15.5" fill="none" stroke="var(--muted)" strokeWidth="3.5" /><circle cx="18" cy="18" r="15.5" fill="none" stroke="url(#ring)" strokeWidth="3.5" strokeLinecap="round" strokeDasharray={`${pct * 97.4} 97.4`} className="transition-all duration-700" /><defs><linearGradient id="ring"><stop offset="0" stopColor="var(--brand-from)" /><stop offset="1" stopColor="var(--brand-to)" /></linearGradient></defs></svg>
            <span className="absolute inset-0 grid place-items-center text-sm font-semibold tabular">{done}/{steps.length}</span>
          </div>
          <div><h3 className="font-semibold">Finish setting up</h3><p className="text-sm text-muted-foreground">A few steps and Envoy is ready.</p></div>
        </div>
        <ul className="flex flex-1 flex-wrap gap-2">
          {steps.map((s) => (
            <li key={s.label}>
              <Link to={s.to} className={cn('group flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm transition', s.done ? 'border-success/25 bg-success/8 text-muted-foreground' : 'hover:border-primary/40 hover:bg-primary/8')}>
                <span className={cn('grid size-4.5 place-items-center rounded-full border transition', s.done ? 'border-transparent bg-success text-white' : 'group-hover:border-primary')}>{s.done && <Check className="size-3" strokeWidth={3} />}</span>
                <span className={cn(s.done && 'line-through decoration-muted-foreground/50')}>{s.label}</span>
                {!s.done && <ArrowRight className="size-3.5 text-muted-foreground transition group-hover:translate-x-0.5 group-hover:text-primary" />}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  )
}

export function Overview({ g, live }: { g: GuildDetail; live: boolean }) {
  const [days, setDays] = useState(14)
  const { data: stats } = useStats(g.guild.id, days)
  const { data: feed, isLoading } = useActivity(g.guild.id)
  const chart = useMemo(() => (stats?.days ?? []).map((d) => ({ day: d.day, ...Object.fromEntries(SERIES.map((s) => [s.key, sum(d.counts, kindsIn(s.key))])) })), [stats])
  const per = (kinds: string[]) => (stats?.days ?? []).map((d) => sum(d.counts, kinds))
  const total = (kinds: string[]) => per(kinds).reduce((a, b) => a + b, 0)
  const modKinds = ['warn', 'timeout', 'kick', 'ban']
  return (
    <>
      <PageHeader icon={<LayoutDashboard />} title="Overview" description={`How ${g.guild.name} has been, and what Envoy is up to.`} actions={<LiveBadge connected={live} />} />
      <Checklist g={g} />
      <Stagger className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Rise><Stat label="Members" value={g.guild.member_count} sub={`+${total(['join'])} joined · ${total(['leave'])} left`} icon={<Users />} color="var(--success)" spark={per(['join'])} /></Rise>
        <Rise><Stat label="Open reports" value={g.counts.open_reports} sub={`${total(['report'])} reported in ${days} days`} icon={<Flag />} color="var(--danger)" spark={per(['report'])} to="reports" /></Rise>
        <Rise><Stat label="Mod actions" value={total(modKinds)} sub={`Warns, timeouts, kicks, bans`} icon={<Gavel />} color="var(--warning)" spark={per(modKinds)} to="moderation" /></Rise>
        <Rise><Stat label="Saved replies used" value={total(['tag'])} sub={`${g.counts.tags} saved repl${g.counts.tags === 1 ? 'y' : 'ies'} · ${days} days`} icon={<Tags />} color="var(--primary)" spark={per(['tag'])} to="tags" /></Rise>
      </Stagger>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_360px]">
        <Card className="flex h-[28rem] flex-col">
          <CardHeader icon={<ActivityIcon />} title="Activity" description="Everything Envoy did or saw, by day."
            action={
              <div className="flex rounded-lg border bg-muted/50 p-0.5 text-xs">
                {[7, 14, 30].map((d) => <button key={d} onClick={() => setDays(d)} className={cn('rounded-md px-2.5 py-1 font-medium transition', d === days ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}>{d}d</button>)}
              </div>
            } />
          <div className="min-h-0 flex-1 px-2 pb-2 pt-4">
            {stats ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chart} margin={{ top: 8, right: 16, bottom: 0, left: -16 }}>
                  <defs>{SERIES.map((s) => <linearGradient key={s.key} id={`fill-${s.key}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={s.color} stopOpacity={0.35} /><stop offset="100%" stopColor={s.color} stopOpacity={0.02} /></linearGradient>)}</defs>
                  <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 6" />
                  <XAxis dataKey="day" tickLine={false} axisLine={false} tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }} tickFormatter={(d: string) => new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} minTickGap={24} />
                  <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }} />
                  <Tooltip content={<ChartTip />} cursor={{ stroke: 'var(--muted-foreground)', strokeDasharray: '4 4' }} />
                  {SERIES.map((s) => <Area key={s.key} type="monotone" dataKey={s.key} name={s.label} stackId="1" stroke={s.color} strokeWidth={2} fill={`url(#fill-${s.key})`} />)}
                </AreaChart>
              </ResponsiveContainer>
            ) : <Skeleton className="h-full w-full" />}
          </div>
          <div className="flex flex-wrap gap-4 px-5 pb-5 text-xs text-muted-foreground">{SERIES.map((s) => <span key={s.key} className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: s.color }} />{s.label}</span>)}</div>
        </Card>

        <div>
          <Card className="flex h-[28rem] flex-col overflow-hidden">
            <CardHeader icon={<Radio />} title="Live feed" description="The latest, as it happens." />
            <div className="min-h-0 flex-1 overflow-y-auto p-2 pt-3 [mask-image:linear-gradient(to_bottom,black_85%,transparent)]">
              {isLoading ? <div className="space-y-2 p-2">{Array.from({ length: 5 }, (_, k) => <Skeleton key={k} className="h-10" />)}</div>
                : !feed?.items.length ? <EmptyState icon={<Radio />} title="Quiet so far">When Envoy does something here, it shows up straight away.</EmptyState>
                : <ul><AnimatePresence initial={false}>{feed.items.slice(0, 25).map((a) => <ActivityRow key={a.id} a={a} people={feed.people} compact />)}</AnimatePresence></ul>}
            </div>
          </Card>
        </div>
      </div>
    </>
  )
}
