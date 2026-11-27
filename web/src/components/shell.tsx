import { AlarmClock, Check, ChevronsUpDown, ExternalLink, Flag, Hand, LayoutDashboard, ListChecks, LogOut, Menu as MenuIcon, Monitor, Moon, Plus, Search, Shield, Sun, Tags, type LucideIcon } from 'lucide-react'
import { motion } from 'motion/react'
import { useState, type ReactNode } from 'react'
import { NavLink, useNavigate } from 'react-router'
import { Drawer } from 'vaul'
import type { GuildDetail } from '@/lib/api'
import { useGuilds, useSession } from '@/lib/queries'
import { useTheme } from '@/lib/theme'
import { cn, modKey } from '@/lib/utils'
import { Logo, ServerIcon } from './bits'
import { Button } from './ui/button'
import { Avatar, Badge, Kbd } from './ui/misc'
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from './ui/overlay'

export interface NavItem { to: string; label: string; icon: LucideIcon; badge?: (g: GuildDetail) => number }
export const NAV: { section: string; items: NavItem[] }[] = [
  { section: 'Server', items: [
    { to: '', label: 'Overview', icon: LayoutDashboard },
    { to: 'welcome', label: 'Welcome', icon: Hand },
    { to: 'moderation', label: 'Moderation', icon: Shield },
    { to: 'reports', label: 'Reports', icon: Flag, badge: (g) => g.counts.open_reports },
  ] },
  { section: 'Community', items: [
    { to: 'tags', label: 'Saved replies', icon: Tags },
    { to: 'role-menus', label: 'Role menus', icon: ListChecks },
    { to: 'reminders', label: 'Reminders', icon: AlarmClock },
  ] },
]

export async function signOut() {
  await fetch('/auth/logout', { method: 'POST', headers: { 'X-Envoy': '1' } })
  location.href = '/'
}

function ServerSwitcher({ guild }: { guild: GuildDetail['guild'] }) {
  const { data: guilds } = useGuilds()
  const navigate = useNavigate()
  return (
    <Menu>
      <MenuTrigger asChild>
        <button className="flex w-full items-center gap-3 rounded-xl border bg-card/60 p-2 text-left transition hover:bg-muted focus-visible:outline-2">
          <ServerIcon name={guild.name} src={guild.icon_url} className="size-9" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold">{guild.name}</span>
            <span className="block text-xs text-muted-foreground">{guild.member_count.toLocaleString()} members</span>
          </span>
          <ChevronsUpDown className="size-4 text-muted-foreground" />
        </button>
      </MenuTrigger>
      <MenuContent align="start" className="w-[var(--radix-dropdown-menu-trigger-width)] min-w-60">
        <MenuLabel>Your servers</MenuLabel>
        {(guilds ?? []).filter((g) => g.envoy && g.manageable).map((g) => (
          <MenuItem key={g.id} onSelect={() => navigate(`/servers/${g.id}`)}>
            <ServerIcon name={g.name} src={g.icon_url} className="size-6 rounded-lg text-[10px]" />
            <span className="flex-1 truncate">{g.name}</span>
            {g.id === guild.id && <Check className="!text-primary" />}
          </MenuItem>
        ))}
        <MenuSeparator />
        <MenuItem onSelect={() => navigate('/servers')}><Plus />Add Envoy to a server</MenuItem>
      </MenuContent>
    </Menu>
  )
}

function Nav({ guild, onNavigate }: { guild: GuildDetail; onNavigate?: () => void }) {
  return (
    <nav className="space-y-6">
      {NAV.map((s) => (
        <div key={s.section}>
          <p className="mb-1.5 px-3 text-[11px] font-medium uppercase tracking-wider text-muted-foreground/80">{s.section}</p>
          <ul className="space-y-0.5">
            {s.items.map((item) => {
              const n = item.badge?.(guild) ?? 0
              return (
                <li key={item.to}>
                  <NavLink to={item.to} end={item.to === ''} viewTransition onClick={onNavigate}
                    className={({ isActive }) => cn('relative flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors', isActive ? 'text-foreground' : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground')}>
                    {({ isActive }) => (
                      <>
                        {isActive && <motion.span layoutId="nav-active" className="absolute inset-0 -z-10 rounded-xl border border-primary/20 bg-primary/10 shadow-[0_0_24px_-8px_var(--glow)]" transition={{ type: 'spring', stiffness: 500, damping: 40 }} />}
                        <item.icon className={cn('size-[18px]', isActive && 'text-primary')} />
                        <span className="flex-1">{item.label}</span>
                        {n > 0 && <Badge tone="danger" className="tabular">{n}</Badge>}
                      </>
                    )}
                  </NavLink>
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </nav>
  )
}

function Sidebar({ guild, onNavigate }: { guild: GuildDetail; onNavigate?: () => void }) {
  return (
    <div className="flex h-full flex-col gap-5 p-4">
      <div className="px-1 pt-1"><Logo /></div>
      <ServerSwitcher guild={guild.guild} />
      <div className="flex-1 overflow-y-auto"><Nav guild={guild} onNavigate={onNavigate} /></div>
      <a href={guild.parley_url} target="_blank" rel="noreferrer" className="group flex items-center gap-2 rounded-xl border border-dashed px-3 py-2.5 text-xs text-muted-foreground transition hover:border-primary/40 hover:text-foreground">
        <ExternalLink className="size-3.5" /> Open {guild.guild.name} in Parley
      </a>
    </div>
  )
}

export function ThemeMenu() {
  const { theme, resolved, setTheme } = useTheme()
  const options = [{ v: 'light', label: 'Light', icon: Sun }, { v: 'dark', label: 'Dark', icon: Moon }, { v: 'system', label: 'System', icon: Monitor }] as const
  return (
    <Menu>
      <MenuTrigger asChild><Button variant="ghost" size="icon" aria-label="Theme">{resolved === 'dark' ? <Moon /> : <Sun />}</Button></MenuTrigger>
      <MenuContent className="min-w-36">
        {options.map((o) => <MenuItem key={o.v} onSelect={() => setTheme(o.v)}><o.icon />{o.label}{theme === o.v && <Check className="ml-auto !text-primary" />}</MenuItem>)}
      </MenuContent>
    </Menu>
  )
}

export function UserMenu() {
  const { data } = useSession()
  const u = data?.user
  if (!u) return null
  return (
    <Menu>
      <MenuTrigger asChild>
        <button className="rounded-full ring-offset-2 ring-offset-background transition hover:ring-2 hover:ring-primary/40" aria-label="Account"><Avatar src={u.avatar_url} name={u.display_name} /></button>
      </MenuTrigger>
      <MenuContent>
        <div className="flex items-center gap-3 px-2.5 py-2">
          <Avatar src={u.avatar_url} name={u.display_name} className="size-9" />
          <div className="min-w-0"><p className="truncate text-sm font-semibold">{u.display_name}</p><p className="truncate text-xs text-muted-foreground">@{u.username}</p></div>
        </div>
        <MenuSeparator />
        <MenuItem onSelect={() => { location.href = '/servers' }}><LayoutDashboard />All servers</MenuItem>
        <MenuItem onSelect={() => void signOut()} className="text-danger [&_svg]:!text-danger"><LogOut />Sign out</MenuItem>
      </MenuContent>
    </Menu>
  )
}

export function SearchButton({ onOpen }: { onOpen: () => void }) {
  return (
    <button onClick={onOpen} className="flex h-9 w-full max-w-72 items-center gap-2 rounded-xl border bg-card/60 px-3 text-sm text-muted-foreground transition hover:border-primary/30 hover:bg-muted sm:w-72">
      <Search className="size-4" /><span className="flex-1 text-left">Search or jump to…</span><Kbd className="max-sm:hidden">{modKey} K</Kbd>
    </button>
  )
}

export function Shell({ guild, children, onSearch }: { guild: GuildDetail; children: ReactNode; onSearch: () => void }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="min-h-dvh">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r bg-card/40 backdrop-blur-xl lg:block"><Sidebar guild={guild} /></aside>
      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b glass px-4 sm:px-6">
          <Drawer.Root direction="left" open={open} onOpenChange={setOpen}>
            <Drawer.Trigger asChild><Button variant="ghost" size="icon" className="lg:hidden" aria-label="Menu"><MenuIcon /></Button></Drawer.Trigger>
            <Drawer.Portal>
              <Drawer.Overlay className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm" />
              <Drawer.Content className="fixed inset-y-0 left-0 z-50 w-72 border-r bg-background outline-none">
                <Drawer.Title className="sr-only">Menu</Drawer.Title>
                <Drawer.Description className="sr-only">Pages for {guild.guild.name}</Drawer.Description>
                <Sidebar guild={guild} onNavigate={() => setOpen(false)} />
              </Drawer.Content>
            </Drawer.Portal>
          </Drawer.Root>
          <SearchButton onOpen={onSearch} />
          <div className="ml-auto flex items-center gap-1"><ThemeMenu /><UserMenu /></div>
        </header>
        <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-8">{children}</main>
      </div>
    </div>
  )
}
