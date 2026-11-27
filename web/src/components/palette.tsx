import { Command } from 'cmdk'
import { ArrowRight, LogOut, Monitor, Moon, Plus, Send, Server, Sun, Tag } from 'lucide-react'
import { Dialog as D } from 'radix-ui'
import { useEffect, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { api } from '@/lib/api'
import { useGuilds, useTags } from '@/lib/queries'
import { useTheme } from '@/lib/theme'
import { ServerIcon } from './bits'
import { NAV, signOut } from './shell'
import { Kbd } from './ui/misc'

function Item({ icon, children, onSelect, hint, keywords }: { icon: ReactNode; children: ReactNode; onSelect: () => void; hint?: ReactNode; keywords?: string[] }) {
  return (
    <Command.Item onSelect={onSelect} keywords={keywords} className="group flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-sm outline-none data-[selected=true]:bg-primary/10 data-[selected=true]:text-foreground [&_svg]:size-4 [&_svg]:text-muted-foreground data-[selected=true]:[&_svg]:text-primary">
      {icon}<span className="flex-1 truncate">{children}</span>{hint}
      <ArrowRight className="opacity-0 transition group-data-[selected=true]:opacity-100" />
    </Command.Item>
  )
}

const Group = ({ heading, children }: { heading: string; children: ReactNode }) => (
  <Command.Group heading={heading} className="mb-2 [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pb-1.5 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-muted-foreground">{children}</Command.Group>
)

/** ⌘K: jump to a page or server, find a saved reply, or do something quickly. */
export function Palette({ open, onOpenChange, guildId }: { open: boolean; onOpenChange: (o: boolean) => void; guildId?: string }) {
  const navigate = useNavigate()
  const { setTheme } = useTheme()
  const { data: guilds } = useGuilds()
  const { data: tags } = useTags(guildId ?? '')
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey)) { e.preventDefault(); onOpenChange(!open) }
      if (e.key === '/' && !open && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) { e.preventDefault(); onOpenChange(true) }
    }
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey)
  }, [open, onOpenChange])
  const go = (to: string) => { onOpenChange(false); navigate(to, { viewTransition: true }) }
  const run = (fn: () => void) => { onOpenChange(false); fn() }
  const base = guildId ? `/servers/${guildId}` : ''
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <D.Content className="fixed left-1/2 top-[12vh] z-50 w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-2xl border bg-popover shadow-2xl data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95">
          <D.Title className="sr-only">Command palette</D.Title>
          <D.Description className="sr-only">Search pages, servers, saved replies and actions</D.Description>
          <Command loop className="[&_[cmdk-input]]:h-14">
            <div className="flex items-center gap-2 border-b px-4">
              <Command.Input autoFocus placeholder="Type a command or search…" className="h-14 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted-foreground" />
              <Kbd>Esc</Kbd>
            </div>
            <Command.List className="max-h-[min(60vh,420px)] overflow-y-auto p-2">
              <Command.Empty className="py-10 text-center text-sm text-muted-foreground">Nothing matches that.</Command.Empty>
              {guildId && (
                <Group heading="Go to">
                  {NAV.flatMap((s) => s.items).map((n) => <Item key={n.to} icon={<n.icon />} onSelect={() => go(`${base}/${n.to}`)}>{n.label}</Item>)}
                </Group>
              )}
              {guildId && (
                <Group heading="Actions">
                  <Item icon={<Plus />} onSelect={() => go(`${base}/tags?new=1`)} keywords={['tag', 'create']}>New saved reply</Item>
                  <Item icon={<Plus />} onSelect={() => go(`${base}/role-menus?new=1`)} keywords={['roles', 'create']}>New role menu</Item>
                  <Item icon={<Send />} keywords={['welcome', 'test']} onSelect={() => run(() => toast.promise(api(`/api/guilds/${guildId}/welcome/test`, { method: 'POST' }), { loading: 'Sending a test welcome…', success: 'Test welcome sent', error: (e: Error) => e.message }))}>Send a test welcome</Item>
                </Group>
              )}
              {guildId && !!tags?.items.length && (
                <Group heading="Saved replies">
                  {tags.items.slice(0, 8).map((t) => <Item key={t.name} icon={<Tag />} keywords={[t.content.slice(0, 80)]} onSelect={() => go(`${base}/tags?edit=${encodeURIComponent(t.name)}`)} hint={<span className="text-xs text-muted-foreground tabular">{t.uses} uses</span>}>{t.name}</Item>)}
                </Group>
              )}
              {!!guilds?.length && (
                <Group heading="Servers">
                  {guilds.filter((g) => g.envoy && g.manageable).map((g) => <Item key={g.id} icon={<ServerIcon name={g.name} src={g.icon_url} className="size-5 rounded-md text-[8px]" />} onSelect={() => go(`/servers/${g.id}`)}>{g.name}</Item>)}
                  <Item icon={<Server />} onSelect={() => go('/servers')}>All servers</Item>
                </Group>
              )}
              <Group heading="Preferences">
                <Item icon={<Sun />} onSelect={() => run(() => setTheme('light'))} keywords={['theme']}>Light theme</Item>
                <Item icon={<Moon />} onSelect={() => run(() => setTheme('dark'))} keywords={['theme']}>Dark theme</Item>
                <Item icon={<Monitor />} onSelect={() => run(() => setTheme('system'))} keywords={['theme']}>Match my system</Item>
                <Item icon={<LogOut />} onSelect={() => run(() => void signOut())}>Sign out</Item>
              </Group>
            </Command.List>
            <div className="flex items-center gap-4 border-t px-4 py-2.5 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5"><Kbd>↑</Kbd><Kbd>↓</Kbd> to move</span>
              <span className="flex items-center gap-1.5"><Kbd>↵</Kbd> to choose</span>
            </div>
          </Command>
        </D.Content>
      </D.Portal>
    </D.Root>
  )
}
