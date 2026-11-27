import { ArrowRight, Crown, Lock, Plus, ServerOff } from 'lucide-react'
import { motion } from 'motion/react'
import { Link } from 'react-router'
import { Logo, ServerIcon } from '@/components/bits'
import { ThemeMenu, UserMenu } from '@/components/shell'
import { Button } from '@/components/ui/button'
import { Badge, EmptyState, Skeleton } from '@/components/ui/misc'
import type { GuildSummary } from '@/lib/api'
import { useGuilds, useSession } from '@/lib/queries'

function ServerCard({ g, n }: { g: GuildSummary; n: number }) {
  const ready = g.envoy && g.manageable
  const body = (
    <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: n * 0.04, type: 'spring', stiffness: 300, damping: 28 }}
      className="ring-brand group relative h-full overflow-hidden rounded-2xl border bg-card p-5 transition hover:-translate-y-0.5 hover:shadow-xl">
      <div aria-hidden className="absolute inset-x-0 top-0 h-20 opacity-60 blur-2xl transition group-hover:opacity-90" style={{ background: 'linear-gradient(90deg, color-mix(in oklch, var(--brand-from) 30%, transparent), color-mix(in oklch, var(--brand-to) 25%, transparent))' }} />
      <div className="relative flex items-start gap-4">
        <ServerIcon name={g.name} src={g.icon_url} className="size-14 rounded-2xl text-base" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{g.name}</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {g.owner && <Badge tone="warning"><Crown />Owner</Badge>}
            {g.envoy ? <Badge tone="success">Envoy is here</Badge> : <Badge>Not added yet</Badge>}
            {g.envoy && !g.manageable && <Badge><Lock />Needs Manage Server</Badge>}
          </div>
        </div>
      </div>
      <div className="relative mt-5 flex items-center justify-end text-sm font-medium">
        {ready && <span className="flex items-center gap-1 text-primary transition group-hover:gap-2">Manage <ArrowRight className="size-4" /></span>}
        {!g.envoy && g.invite_url && <span className="flex items-center gap-1 text-muted-foreground transition group-hover:text-foreground"><Plus className="size-4" />Add Envoy</span>}
      </div>
    </motion.div>
  )
  if (ready) return <Link to={`/servers/${g.id}`} viewTransition className="block h-full rounded-2xl">{body}</Link>
  if (!g.envoy && g.invite_url) return <a href={g.invite_url} className="block h-full rounded-2xl">{body}</a>
  return <div className="h-full cursor-not-allowed opacity-70">{body}</div>
}

export function Servers() {
  const { data: session } = useSession()
  const { data, isLoading } = useGuilds()
  const ready = (data ?? []).filter((g) => g.envoy && g.manageable)
  const rest = (data ?? []).filter((g) => !(g.envoy && g.manageable))
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-20 border-b glass">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6"><Link to="/"><Logo /></Link><div className="flex items-center gap-1"><ThemeMenu /><UserMenu /></div></div>
      </header>
      <main className="mx-auto max-w-6xl px-6 py-10">
        <h1 className="text-3xl font-semibold tracking-tight">Hi {session?.user?.display_name ?? 'there'} 👋</h1>
        <p className="mt-1.5 text-muted-foreground">Pick a server to set Envoy up, or add Envoy to another one.</p>
        {isLoading ? (
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 6 }, (_, k) => <Skeleton key={k} className="h-36 rounded-2xl" />)}</div>
        ) : !data?.length ? (
          <EmptyState icon={<ServerOff />} title="No servers yet" action={session && <Button asChild variant="brand"><a href={session.invite_url}>Add Envoy to a server</a></Button>}>Join or create a server in Parley, then add Envoy to it.</EmptyState>
        ) : (
          <>
            {!!ready.length && <section className="mt-8"><h2 className="mb-3 text-sm font-medium text-muted-foreground">Manage</h2><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{ready.map((g, n) => <ServerCard key={g.id} g={g} n={n} />)}</div></section>}
            {!!rest.length && <section className="mt-10"><h2 className="mb-3 text-sm font-medium text-muted-foreground">Other servers</h2><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{rest.map((g, n) => <ServerCard key={g.id} g={g} n={n + ready.length} />)}</div></section>}
          </>
        )}
      </main>
    </div>
  )
}
