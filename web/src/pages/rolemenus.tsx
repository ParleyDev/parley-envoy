import { ChevronDown, ExternalLink, Hash, ListChecks, Lock, Pencil, Plus, Search, Trash2, TriangleAlert } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { Checkbox } from 'radix-ui'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { MessagePreview, PageHeader, PersonChip, RoleChip } from '@/components/bits'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Hint, Input, Label, Textarea } from '@/components/ui/form'
import { EmptyState, Skeleton } from '@/components/ui/misc'
import { Confirm, Dialog, DialogContent, Tip } from '@/components/ui/overlay'
import { ChannelSelect } from '@/components/ui/select'
import { api, type GuildDetail, type RoleMenu } from '@/lib/api'
import { keys, useAction, useMenus } from '@/lib/queries'
import { ago, cn } from '@/lib/utils'

function Editor({ g, menu, max, onDone }: { g: GuildDetail; menu: RoleMenu | null; max: number; onDone: () => void }) {
  const [channel, setChannel] = useState<string | null>(menu?.channel_id ?? null)
  const [title, setTitle] = useState(menu?.title ?? '')
  const [description, setDescription] = useState(menu?.description ?? '')
  const [picked, setPicked] = useState<string[]>(menu?.roles ?? [])
  const [q, setQ] = useState('')
  const roles = g.roles.filter((r) => !r.managed && (!q || r.name.toLowerCase().includes(q.toLowerCase())))
  const save = useAction(g.guild.id,
    () => menu
      ? api(`/api/guilds/${g.guild.id}/rolemenus/${menu.id}`, { method: 'PATCH', body: { title, description, roles: picked } })
      : api(`/api/guilds/${g.guild.id}/rolemenus`, { method: 'POST', body: { channel_id: channel, title, description, roles: picked } }),
    [keys.menus(g.guild.id)], () => { toast.success(menu ? 'Menu updated in place' : 'Role menu posted', { description: menu ? 'Everyone sees the new version straight away.' : `In #${g.channels.find((c) => c.id === channel)?.name}` }); onDone() })
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= max ? p : [...p, id]))
  const above = picked.filter((id) => g.roles.find((r) => r.id === id)?.above_bot)
  const ok = title.trim() && picked.length && (menu || channel)
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (ok) save.mutate(undefined) }} className="grid gap-6 md:grid-cols-[1fr_1fr]">
      <div className="space-y-4">
        {!menu && <div><Label htmlFor="menu-channel">Post in</Label><ChannelSelect id="menu-channel" value={channel} onChange={setChannel} channels={g.channels} categories={g.categories} /></div>}
        <div><Label htmlFor="menu-title">Title</Label><Input id="menu-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Pick your pronouns" maxLength={256} autoFocus /></div>
        <div><Label htmlFor="menu-desc">Description <span className="font-normal text-muted-foreground">(optional)</span></Label><Textarea id="menu-desc" rows={2} className="min-h-0" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Pick as many as you like. Pick again to change them." maxLength={1000} /></div>
        <div>
          <div className="flex items-center justify-between"><Label>Roles</Label><span className="text-xs text-muted-foreground tabular">{picked.length}/{max}</span></div>
          <div className="rounded-xl border">
            <div className="relative border-b"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a role" className="h-10 w-full bg-transparent pl-9 pr-3 text-sm outline-none" /></div>
            <ul className="max-h-56 overflow-y-auto p-1">
              {roles.map((r) => {
                const on = picked.includes(r.id)
                const row = (
                  <label className={cn('flex items-center gap-3 rounded-lg px-2.5 py-2 text-sm', r.problem ? 'cursor-not-allowed opacity-50' : 'cursor-pointer hover:bg-muted')}>
                    <Checkbox.Root checked={on} disabled={!!r.problem} onCheckedChange={() => toggle(r.id)} className="grid size-4.5 shrink-0 place-items-center rounded-md border bg-background data-[state=checked]:border-transparent data-[state=checked]:bg-brand">
                      <Checkbox.Indicator><svg viewBox="0 0 12 12" className="size-3 text-white"><path d="M2.5 6.5 5 9l4.5-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg></Checkbox.Indicator>
                    </Checkbox.Root>
                    <span className="size-2.5 rounded-full" style={{ background: r.color ?? 'var(--muted-foreground)' }} />
                    <span className="flex-1 truncate">{r.name}</span>
                    {r.problem ? <Lock className="size-3.5" /> : r.above_bot && <TriangleAlert className="size-3.5 text-warning" />}
                  </label>
                )
                return <li key={r.id}>{r.problem ? <Tip content={r.problem} side="left">{row}</Tip> : r.above_bot ? <Tip content="This role is above Envoy’s, so Envoy can’t give it out yet." side="left">{row}</Tip> : row}</li>
              })}
            </ul>
          </div>
          <Hint>Roles with moderator powers can’t go in a menu.</Hint>
        </div>
      </div>
      <div className="flex flex-col">
        <Label>Preview</Label>
        <div className="flex-1 rounded-xl bg-muted/40 p-3">
          <MessagePreview bot={g.bot} embed={{ title: title || 'Untitled menu', description: description || 'Pick as many as you like. Pick again to change them.' }}>
            <div className="mt-2 flex max-w-md items-center justify-between rounded-lg border bg-background px-3 py-2 text-sm text-muted-foreground">Pick roles<ChevronDown className="size-4" /></div>
            {!!picked.length && <div className="mt-2 flex max-w-md flex-wrap gap-1.5">{picked.map((id) => { const r = g.roles.find((x) => x.id === id); return r && <RoleChip key={id} role={r} /> })}</div>}
          </MessagePreview>
        </div>
        {!!above.length && <p className="mt-3 flex gap-2 rounded-xl border border-warning/30 bg-warning/10 p-3 text-xs"><TriangleAlert className="size-4 shrink-0 text-warning" />Drag Envoy’s role above {above.length === 1 ? 'that role' : 'those roles'} in Server Settings → Roles, or picking {above.length === 1 ? 'it' : 'them'} will fail.</p>}
        <div className="mt-4 flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onDone}>Cancel</Button><Button type="submit" variant="brand" disabled={!ok || !g.me.manage_roles} loading={save.isPending}>{menu ? 'Update menu' : 'Post menu'}</Button></div>
      </div>
    </form>
  )
}

export function RoleMenus({ g }: { g: GuildDetail }) {
  const { data, isLoading } = useMenus(g.guild.id)
  const [params, setParams] = useSearchParams()
  const [editing, setEditing] = useState<RoleMenu | null | 'new'>(null)
  const del = useAction(g.guild.id, (id: number) => api(`/api/guilds/${g.guild.id}/rolemenus/${id}`, { method: 'DELETE' }), [keys.menus(g.guild.id)], () => toast.success('Menu deleted'))
  useEffect(() => { if (params.get('new')) { setEditing('new'); setParams({}, { replace: true }) } }, [params, setParams])
  const roleById = useMemo(() => new Map(g.roles.map((r) => [r.id, r])), [g.roles])
  return (
    <>
      <PageHeader icon={<ListChecks />} title="Role menus" description="Menus people use to give themselves roles: pronouns, games, notifications. Edit them here and they change in place."
        actions={<Button variant="brand" onClick={() => setEditing('new')} disabled={!g.me.manage_roles}><Plus />New role menu</Button>} />
      {!!g.blocked_roles.length && (
        <div className="mb-4 flex gap-3 rounded-xl border border-warning/30 bg-warning/10 p-4 text-sm">
          <TriangleAlert className="size-5 shrink-0 text-warning" />
          <p>Some menu roles sit above Envoy’s own role, so picking them fails: {g.blocked_roles.map((id) => roleById.get(id)?.name).join(', ')}. In Parley, open <b>Server Settings → Roles</b> and drag <b>{g.bot.name}</b> above them.</p>
        </div>
      )}
      {isLoading ? <div className="grid gap-3 md:grid-cols-2">{Array.from({ length: 2 }, (_, k) => <Skeleton key={k} className="h-44 rounded-2xl" />)}</div>
        : !data?.items.length ? <Card><EmptyState icon={<ListChecks />} title="No role menus yet" action={<Button variant="brand" onClick={() => setEditing('new')} disabled={!g.me.manage_roles}><Plus />Post the first one</Button>}>Post a menu and members pick their own roles, no moderator needed.</EmptyState></Card>
        : (
          <ul className="grid gap-3 md:grid-cols-2">
            <AnimatePresence initial={false}>
              {data.items.map((m) => (
                <motion.li key={m.id} layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.96 }}>
                  <Card className="flex h-full flex-col p-5">
                    <div className="flex items-start gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold">{m.title}</p>
                        <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground"><Hash className="size-3" />{m.channel_name ?? 'deleted channel'} · {ago(m.created_at)} by <PersonChip person={data.people[m.created_by]} id={m.created_by} /></p>
                      </div>
                      <div className="flex gap-0.5">
                        <Button asChild variant="ghost" size="icon-sm" aria-label="Open in Parley"><a href={m.link} target="_blank" rel="noreferrer"><ExternalLink /></a></Button>
                        <Button variant="ghost" size="icon-sm" aria-label="Edit" onClick={() => setEditing(m)} disabled={!g.me.manage_roles}><Pencil /></Button>
                        <Confirm title={`Delete “${m.title}”?`} description="The menu’s message is deleted. People keep the roles they picked." action="Delete menu" onConfirm={() => del.mutate(m.id)}
                          trigger={<Button variant="ghost" size="icon-sm" aria-label="Delete" className="hover:text-danger" disabled={!g.me.manage_roles}><Trash2 /></Button>} />
                      </div>
                    </div>
                    {m.description && <p className="mt-3 line-clamp-2 text-sm text-muted-foreground">{m.description}</p>}
                    <div className="mt-4 flex flex-wrap gap-1.5">{m.roles.map((id) => { const r = roleById.get(id); return r ? <RoleChip key={id} role={r} className={cn(g.blocked_roles.includes(id) && 'border-warning/50')} /> : <RoleChip key={id} role={{ name: 'deleted role', color: null }} className="opacity-50" /> })}</div>
                  </Card>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        )}
      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        {editing !== null && <DialogContent wide title={editing === 'new' ? 'New role menu' : 'Edit role menu'} description={editing === 'new' ? 'Envoy posts it as a message with a menu.' : 'The posted message changes in place.'}><Editor g={g} menu={editing === 'new' ? null : editing} max={data?.max_roles ?? 25} onDone={() => setEditing(null)} /></DialogContent>}
      </Dialog>
    </>
  )
}
