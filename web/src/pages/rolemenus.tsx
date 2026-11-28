import { ArrowRight, ChevronDown, ExternalLink, Hash, ListChecks, Lock, Pencil, Plus, Search, SmilePlus, Trash2, TriangleAlert } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { Checkbox, Popover } from 'radix-ui'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { MessagePreview, PageHeader, PersonChip, RoleChip } from '@/components/bits'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Hint, Input, Label, Textarea } from '@/components/ui/form'
import { Badge, EmptyState, Skeleton } from '@/components/ui/misc'
import { Confirm, Dialog, DialogContent, Tip } from '@/components/ui/overlay'
import { ChannelSelect, Option, Select } from '@/components/ui/select'
import { api, type GuildDetail, type GuildEmoji, type RoleMenu } from '@/lib/api'
import { keys, useAction, useMenus } from '@/lib/queries'
import { ago, cn } from '@/lib/utils'

/** Emojis handed out in order as roles are added to a reaction menu (Parley takes no keycaps: they hold a digit). */
const DEFAULT_EMOJIS = ['🔴', '🟠', '🟡', '🟢', '🔵', '🟣', '🟤', '⚫', '⚪', '❤️', '🧡', '💛', '💚', '💙', '💜', '🤍', '⭐', '🌙', '☀️', '🔥', '💧', '🍀', '🎮', '🎨', '🎵']
const PALETTE = [...DEFAULT_EMOJIS, '👍', '👋', '🎉', '✨', '💬', '📢', '📚', '🎬', '🎧', '🏆', '🐱', '🐶', '🍕', '☕', '🌸', '🌈', '⚡', '🚀', '🛡️', '♂️', '♀️', '⚧️', '🏳️‍🌈', '🔔']
const CUSTOM = /^<a?:([A-Za-z0-9_]+):([0-9a-f-]{36})>$/i

/** An emoji as a reaction shows it: a server emoji's picture, or the character. */
export function Emoji({ token, emojis, className }: { token: string; emojis: GuildEmoji[]; className?: string }) {
  const m = CUSTOM.exec(token)
  if (m) { const e = emojis.find((x) => x.id === m[2]); return e?.url ? <img src={e.url} alt={`:${m[1]}:`} className={cn('inline-block size-5 object-contain', className)} /> : <span className={className}>:{m[1]}:</span> }
  return <span className={cn('leading-none', className)}>{token}</span>
}

function EmojiPicker({ value, emojis, taken, onPick, label }: { value: string; emojis: GuildEmoji[]; taken: string[]; onPick: (e: string) => void; label: string }) {
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState('')
  const pick = (e: string) => { onPick(e); setOpen(false); setTyped('') }
  const cell = (token: string, body: ReactNode, title: string) => (
    <button key={token} type="button" title={title} disabled={taken.includes(token) && token !== value} onClick={() => pick(token)}
      className={cn('grid size-8 place-items-center rounded-md text-lg hover:bg-muted disabled:opacity-25', token === value && 'bg-brand/15 ring-1 ring-brand')}>{body}</button>
  )
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button type="button" aria-label={label} className="grid size-9 shrink-0 place-items-center rounded-lg border bg-background text-lg hover:border-brand/60" data-emoji-pick><Emoji token={value} emojis={emojis} /></button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content side="bottom" align="start" sideOffset={6} className="z-[60] w-72 rounded-xl border bg-popover p-2 shadow-2xl" data-emoji-palette>
          {!!emojis.length && <><p className="px-1 pb-1 text-xs text-muted-foreground">This server</p><div className="mb-2 grid grid-cols-8 gap-0.5">{emojis.map((e) => cell(e.token, e.url ? <img src={e.url} alt="" className="size-6 object-contain" /> : `:${e.name}:`, `:${e.name}:`))}</div></>}
          <p className="px-1 pb-1 text-xs text-muted-foreground">Emoji</p>
          <div className="grid grid-cols-8 gap-0.5">{PALETTE.map((e) => cell(e, e, e))}</div>
          <form className="mt-2 flex gap-1.5" onSubmit={(ev) => { ev.preventDefault(); if (typed.trim()) pick(typed.trim()) }}>
            <Input value={typed} onChange={(ev) => setTyped(ev.target.value)} placeholder="Or type or paste one" className="h-8 text-sm" aria-label="Type or paste an emoji" maxLength={64} />
            <Button type="submit" size="sm" variant="secondary" disabled={!typed.trim()}>Use</Button>
          </form>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}

/** "Any number", "Just one" or "Up to N" (N below the number of roles offered). */
const limitLabel = (max: number) => (max === 0 ? 'Any number' : max === 1 ? 'Just one' : `Up to ${max}`)

function Editor({ g, menu, max, onDone }: { g: GuildDetail; menu: RoleMenu | null; max: number; onDone: () => void }) {
  const [channel, setChannel] = useState<string | null>(menu?.channel_id ?? null)
  const [title, setTitle] = useState(menu?.title ?? '')
  const [description, setDescription] = useState(menu?.description ?? '')
  const [picked, setPicked] = useState<string[]>(menu?.roles ?? [])
  const [kind, setKind] = useState<RoleMenu['kind']>(menu?.kind ?? 'select')
  const [limit, setLimit] = useState(menu?.max_picks ?? 0)
  const [emojiOf, setEmojiOf] = useState<Record<string, string>>(() => Object.fromEntries((menu?.roles ?? []).map((r, n) => [r, menu?.emojis[n] ?? ''])))
  const [q, setQ] = useState('')
  const roles = g.roles.filter((r) => !r.managed && (!q || r.name.toLowerCase().includes(q.toLowerCase())))
  // A reaction menu gives each role an emoji: new ones get the next unused default.
  const withEmojis = (ids: string[], current: Record<string, string>) => {
    const next = { ...current }
    for (const id of ids) if (!next[id]) next[id] = DEFAULT_EMOJIS.find((e) => !ids.some((x) => next[x] === e)) ?? ''
    return next
  }
  useEffect(() => { if (kind === 'reactions') setEmojiOf((cur) => withEmojis(picked, cur)) }, [kind, picked])
  // The limit has to stay below the number of roles (at or above it means any number).
  const shownLimit = limit >= picked.length ? 0 : limit
  const emojis = picked.map((id) => emojiOf[id] ?? '')
  const body = { title, description, roles: picked, kind, max: shownLimit, emojis: kind === 'reactions' ? emojis : [] }
  const save = useAction(g.guild.id,
    () => menu
      ? api(`/api/guilds/${g.guild.id}/rolemenus/${menu.id}`, { method: 'PATCH', body })
      : api(`/api/guilds/${g.guild.id}/rolemenus`, { method: 'POST', body: { channel_id: channel, ...body } }),
    [keys.menus(g.guild.id)], () => { toast.success(menu ? 'Menu updated in place' : 'Role menu posted', { description: menu ? 'Everyone sees the new version straight away.' : `In #${g.channels.find((c) => c.id === channel)?.name}` }); onDone() })
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= max ? p : [...p, id]))
  const above = picked.filter((id) => g.roles.find((r) => r.id === id)?.above_bot)
  const emojisOk = kind === 'select' || (emojis.every(Boolean) && new Set(emojis).size === emojis.length)
  const ok = title.trim() && picked.length && (menu || channel) && emojisOk
  const how = kind === 'reactions'
    ? (shownLimit === 1 ? 'React to pick one. Reacting to another swaps it.' : shownLimit ? `React to pick up to ${shownLimit}. Remove a reaction to give that role back.` : 'React to get a role. Remove your reaction to give it back.')
    : (shownLimit === 1 ? 'Pick one. Pick again to change it.' : shownLimit ? `Pick up to ${shownLimit}. Pick again to change them.` : 'Pick as many as you like. Pick again to change them.')
  const style = (k: RoleMenu['kind'], icon: ReactNode, label: string) => (
    <button type="button" onClick={() => setKind(k)} disabled={!!menu} aria-pressed={kind === k} data-menu-style={k}
      className={cn('flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors', kind === k ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground', menu && kind !== k && 'opacity-40')}>{icon}{label}</button>
  )
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (ok) save.mutate(undefined) }} className="grid gap-6 md:grid-cols-[1fr_1fr]">
      <div className="space-y-4">
        <div>
          <Label>Style</Label>
          <div className="flex gap-1 rounded-xl bg-muted p-1">{style('select', <ListChecks className="size-4" />, 'Select menu')}{style('reactions', <SmilePlus className="size-4" />, 'Reactions')}</div>
          <Hint>{menu ? 'The style stays as posted. Post a new menu to change it.' : kind === 'reactions' ? 'People react with an emoji to get its role, and take the reaction off to give it back.' : 'People pick from a menu under the message.'}</Hint>
        </div>
        {!menu && <div><Label htmlFor="menu-channel">Post in</Label><ChannelSelect id="menu-channel" value={channel} onChange={setChannel} channels={g.channels} categories={g.categories} /></div>}
        <div><Label htmlFor="menu-title">Title</Label><Input id="menu-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Pick your pronouns" maxLength={256} autoFocus /></div>
        <div><Label htmlFor="menu-desc">Description <span className="font-normal text-muted-foreground">(optional)</span></Label><Textarea id="menu-desc" rows={2} className="min-h-0" value={description} onChange={(e) => setDescription(e.target.value)} placeholder={kind === 'reactions' ? 'A line above the roles' : how} maxLength={1000} /></div>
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
        {kind === 'reactions' && !!picked.length && (
          <div data-menu-emojis>
            <Label>Emojis</Label>
            <ul className="space-y-1.5">
              {picked.map((id) => { const r = g.roles.find((x) => x.id === id); return r && (
                <li key={id} className="flex items-center gap-2.5 text-sm">
                  <EmojiPicker value={emojiOf[id] ?? ''} emojis={g.emojis} taken={emojis} label={`Emoji for ${r.name}`} onPick={(e) => setEmojiOf((cur) => ({ ...cur, [id]: e }))} />
                  <ArrowRight className="size-4 text-muted-foreground" /><RoleChip role={r} />
                </li>
              ) })}
            </ul>
            {!emojisOk && <Hint className="text-danger">Give each role a different emoji.</Hint>}
          </div>
        )}
        <div>
          <Label htmlFor="menu-limit">Each person can have</Label>
          <Select id="menu-limit" value={String(shownLimit)} onChange={(v) => setLimit(Number(v ?? 0))} placeholder="Any number" disabled={picked.length < 2}>
            {[0, ...Array.from({ length: Math.max(0, picked.length - 1) }, (_, n) => n + 1)].map((n) => <Option key={n} value={String(n)}>{limitLabel(n)}</Option>)}
          </Select>
          <Hint>{shownLimit === 1 ? (kind === 'reactions' ? 'Reacting to another role swaps it, and the old reaction comes off.' : 'The menu takes a single pick.') : shownLimit ? (kind === 'reactions' ? `A reaction past ${shownLimit} is taken off again.` : `The menu takes up to ${shownLimit} picks.`) : 'Of the roles in this menu.'}</Hint>
        </div>
      </div>
      <div className="flex flex-col">
        <Label>Preview</Label>
        <div className="flex-1 rounded-xl bg-muted/40 p-3">
          {kind === 'reactions' ? (
            <MessagePreview bot={g.bot}>
              <div className="mt-2 max-w-md rounded-lg border-l-4 bg-muted/60 p-3" style={{ borderLeftColor: 'var(--primary)' }} data-preview-reactions>
                <p className="font-semibold">{title || 'Untitled menu'}</p>
                {description && <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{description}</p>}
                <ul className="mt-2 space-y-1 text-sm">{picked.map((id) => { const r = g.roles.find((x) => x.id === id); return r && <li key={id} className="flex items-center gap-2"><Emoji token={emojiOf[id] ?? ''} emojis={g.emojis} /><span className="text-muted-foreground">➜</span><RoleChip role={r} /></li> })}</ul>
                <p className="mt-3 text-xs text-muted-foreground">{how}</p>
              </div>
              {!!picked.length && <div className="mt-2 flex max-w-md flex-wrap gap-1.5">{picked.map((id) => <span key={id} className="inline-flex items-center gap-1.5 rounded-lg border border-brand/40 bg-brand/10 px-2 py-0.5 text-sm"><Emoji token={emojiOf[id] ?? ''} emojis={g.emojis} className="text-base" /><span className="tabular text-xs">1</span></span>)}</div>}
            </MessagePreview>
          ) : (
            <MessagePreview bot={g.bot} embed={{ title: title || 'Untitled menu', description: description || how }}>
              <div className="mt-2 flex max-w-md items-center justify-between rounded-lg border bg-background px-3 py-2 text-sm text-muted-foreground">{shownLimit === 1 ? 'Pick a role' : 'Pick roles'}<ChevronDown className="size-4" /></div>
              {!!picked.length && <div className="mt-2 flex max-w-md flex-wrap gap-1.5">{picked.map((id) => { const r = g.roles.find((x) => x.id === id); return r && <RoleChip key={id} role={r} /> })}</div>}
            </MessagePreview>
          )}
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
      <PageHeader icon={<ListChecks />} title="Role menus" description="Menus and reaction roles people use to give themselves roles: pronouns, games, notifications. Edit them here and they change in place."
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
                    <div className="mt-3 flex flex-wrap gap-1.5" data-menu-badges>
                      <Badge tone={m.kind === 'reactions' ? 'info' : 'muted'}>{m.kind === 'reactions' ? <><SmilePlus className="size-3" />Reactions</> : <><ListChecks className="size-3" />Select menu</>}</Badge>
                      <Badge tone="muted">{m.max_picks === 1 ? 'Just one' : m.max_picks ? `Up to ${m.max_picks}` : 'Any number'}</Badge>
                    </div>
                    {m.description && <p className="mt-3 line-clamp-2 text-sm text-muted-foreground">{m.description}</p>}
                    <div className="mt-4 flex flex-wrap gap-1.5">{m.roles.map((id, n) => { const r = roleById.get(id); const chip = r ? <RoleChip role={r} className={cn(g.blocked_roles.includes(id) && 'border-warning/50')} /> : <RoleChip role={{ name: 'deleted role', color: null }} className="opacity-50" />; return m.kind === 'reactions' ? <span key={id} className="inline-flex items-center gap-1"><Emoji token={m.emojis[n] ?? ''} emojis={g.emojis} />{chip}</span> : <span key={id}>{chip}</span> })}</div>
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
