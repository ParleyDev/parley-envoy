import { ArrowRight, Flag, Hand, ListChecks, Radio, Shield, Sparkles, Tags } from 'lucide-react'
import { motion } from 'motion/react'
import { Link } from 'react-router'
import { Logo, MessagePreview } from '@/components/bits'
import { ThemeMenu } from '@/components/shell'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/misc'
import { useSession } from '@/lib/queries'

const FEATURES = [
  { icon: Shield, title: 'Moderation that checks rank', text: 'Warnings, timeouts, kicks and bans, logged, with Parley’s own warnings and audit log reasons.' },
  { icon: Flag, title: 'Reports, handled once', text: 'Members report a message; the first moderator to act wins, from Parley or from here.' },
  { icon: Hand, title: 'Warm welcomes', text: 'Greet new members your way, with a live preview of exactly what they’ll see.' },
  { icon: ListChecks, title: 'Self-serve roles', text: 'Menus people use to pick roles, never ones with moderator powers. Edit them in place.' },
  { icon: Tags, title: 'Saved replies', text: 'Answers to the questions you get every day, a slash command away, with usage stats.' },
  { icon: Radio, title: 'Live activity', text: 'Watch what Envoy does as it happens, with charts of the last few weeks.' },
]

const ERRORS: Record<string, string> = { denied: 'You didn’t allow Envoy to see who you are, so you’re not signed in.', expired: 'That sign-in took too long. Try again.', signin: 'Parley didn’t accept the sign-in. Try again.' }

export function Landing() {
  const { data } = useSession()
  const signedIn = !!data?.user
  const error = ERRORS[new URLSearchParams(location.search).get('error') ?? '']
  return (
    <div className="relative min-h-dvh overflow-hidden">
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-grid [mask-image:radial-gradient(ellipse_at_top,black,transparent_70%)]" />
      <div aria-hidden className="pointer-events-none absolute -top-40 left-1/2 h-[560px] w-[900px] -translate-x-1/2 animate-float rounded-full bg-[radial-gradient(closest-side,color-mix(in_oklch,var(--brand-from)_45%,transparent),transparent)] blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -right-40 top-40 h-[420px] w-[420px] animate-float rounded-full bg-[radial-gradient(closest-side,color-mix(in_oklch,var(--brand-to)_35%,transparent),transparent)] blur-3xl [animation-delay:-4s]" />

      <header className="relative mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <Logo />
        <div className="flex items-center gap-2">
          <ThemeMenu />
          {signedIn ? <Button asChild variant="outline"><Link to="/servers">Dashboard</Link></Button> : <Button asChild variant="outline"><a href="/auth/login">Sign in</a></Button>}
        </div>
      </header>

      <main className="relative mx-auto max-w-6xl px-6 pb-24">
        <section className="grid items-center gap-12 pt-12 lg:grid-cols-[1.1fr_1fr] lg:pt-20">
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}>
            <Badge tone="primary" className="mb-5 px-3 py-1 text-xs"><Sparkles />An example bot for Parley</Badge>
            <h1 className="text-balance text-4xl font-semibold leading-[1.05] tracking-tight sm:text-6xl">
              Your server’s <span className="text-gradient">quiet helper</span>, now with a dashboard.
            </h1>
            <p className="mt-5 max-w-xl text-pretty text-lg text-muted-foreground">
              Envoy moderates, welcomes, hands out roles and remembers your answers. Set it all up here, and see what it’s doing, live.
            </p>
            {error && <p className="mt-5 rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-sm">{error}</p>}
            <div className="mt-8 flex flex-wrap gap-3">
              {signedIn
                ? <Button asChild variant="brand" size="lg"><Link to="/servers">Open the dashboard<ArrowRight /></Link></Button>
                : <Button asChild variant="brand" size="lg"><a href="/auth/login">Sign in with Parley<ArrowRight /></a></Button>}
              {data && <Button asChild variant="outline" size="lg"><a href={data.invite_url}>Add to a server</a></Button>}
            </div>
            <p className="mt-4 text-xs text-muted-foreground">Envoy only asks to see who you are and which servers you’re in.</p>
          </motion.div>

          <motion.div initial={{ opacity: 0, y: 24, rotate: -1 }} animate={{ opacity: 1, y: 0, rotate: 0 }} transition={{ duration: 0.8, delay: 0.15, ease: [0.16, 1, 0.3, 1] }} className="relative">
            <div className="absolute -inset-4 -z-10 rounded-[28px] bg-brand opacity-20 blur-2xl" />
            <div className="space-y-3 rounded-3xl border glass p-4 shadow-2xl">
              <MessagePreview bot={{ name: data?.bot.name ?? 'Envoy', avatar_url: data?.bot.avatar_url ?? null }} content={'Welcome to **Cosy Corner**, <@new>! 👋 Grab some roles in <#roles>.'} names={{ user: () => 'Robin', channel: () => 'roles' }} />
              <MessagePreview bot={{ name: data?.bot.name ?? 'Envoy', avatar_url: data?.bot.avatar_url ?? null }} embed={{ title: 'Report #12', description: 'Spam link in #general · reported by Sam', color: '#ed4245' }}>
                <div className="mt-2 flex flex-wrap gap-2">
                  <span className="rounded-md bg-danger px-3 py-1.5 text-xs font-medium text-white">Delete message</span>
                  <span className="rounded-md bg-muted px-3 py-1.5 text-xs font-medium">Time out 1 hour</span>
                  <span className="rounded-md bg-success px-3 py-1.5 text-xs font-medium text-white">Dismiss</span>
                </div>
              </MessagePreview>
            </div>
          </motion.div>
        </section>

        <section className="mt-28">
          <h2 className="text-center text-sm font-medium uppercase tracking-widest text-muted-foreground">What Envoy does</h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f, n) => (
              <motion.div key={f.title} initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-60px' }} transition={{ delay: n * 0.05, duration: 0.5 }}
                className="ring-brand group rounded-2xl border bg-card/70 p-5 backdrop-blur transition hover:-translate-y-0.5">
                <div className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary ring-1 ring-primary/20 transition group-hover:bg-brand group-hover:text-white"><f.icon className="size-5" /></div>
                <h3 className="mt-4 font-semibold">{f.title}</h3>
                <p className="mt-1.5 text-sm text-muted-foreground">{f.text}</p>
              </motion.div>
            ))}
          </div>
        </section>
      </main>
      <footer className="relative border-t py-8 text-center text-xs text-muted-foreground">Envoy is open source (Apache-2.0) · <a className="underline-offset-4 hover:underline" href="https://github.com/ParleyDev/parley-envoy">ParleyDev/parley-envoy</a></footer>
    </div>
  )
}
