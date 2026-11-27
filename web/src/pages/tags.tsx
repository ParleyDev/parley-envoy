import { Copy, Pencil, Plus, Search, Tags as TagsIcon, Trash2 } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { MessagePreview, PageHeader, PersonChip } from '@/components/bits'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Hint, Input, Label, Textarea } from '@/components/ui/form'
import { EmptyState, Kbd, Skeleton } from '@/components/ui/misc'
import { Confirm, Dialog, DialogContent } from '@/components/ui/overlay'
import { api, type GuildDetail, type Tag } from '@/lib/api'
import { renderMarkdown } from '@/lib/markdown'
import { keys, useAction, useTags } from '@/lib/queries'
import { ago } from '@/lib/utils'

const tidy = (s: string) => s.trim().toLowerCase().replace(/\s+/g, '-')
const valid = (s: string) => /^[a-z0-9_-]{1,32}$/.test(tidy(s))

function Editor({ g, tag, onDone }: { g: GuildDetail; tag: Tag | null; onDone: () => void }) {
  const [name, setName] = useState(tag?.name ?? '')
  const [content, setContent] = useState(tag?.content ?? '')
  const save = useAction(g.guild.id, () => api(`/api/guilds/${g.guild.id}/tags/${encodeURIComponent(tag?.name ?? tidy(name))}`, { method: 'PUT', body: { content, ...(tag ? { rename: tidy(name) } : {}) } }), [keys.tags(g.guild.id)],
    () => { toast.success(tag ? 'Saved reply updated' : 'Saved reply created', { description: `Post it with /tag name:${tidy(name)}` }); onDone() })
  const ok = valid(name) && content.trim().length > 0
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (ok) save.mutate(undefined) }} className="grid gap-5 md:grid-cols-2">
      <div className="space-y-4">
        <div>
          <Label htmlFor="tag-name">Name</Label>
          <Input id="tag-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="rules" autoFocus maxLength={40} />
          <Hint>{name && !valid(name) ? <span className="text-danger">Up to 32 letters, digits, - or _.</span> : <>People use it as <span className="font-mono">/tag name:{tidy(name) || 'rules'}</span></>}</Hint>
        </div>
        <div>
          <div className="flex justify-between"><Label htmlFor="tag-content">What it says</Label><span className="text-xs text-muted-foreground tabular">{content.length}/2000</span></div>
          <Textarea id="tag-content" value={content} onChange={(e) => setContent(e.target.value)} maxLength={2000} rows={8} placeholder="Be kind. No spam. Keep it on topic." />
        </div>
      </div>
      <div className="flex flex-col">
        <Label>Preview</Label>
        <div className="flex-1 rounded-xl bg-muted/40 p-3"><MessagePreview bot={g.bot} content={content || '_Write something…_'} names={{ channel: (id) => g.channels.find((c) => c.id === id)?.name ?? 'channel' }} /></div>
        <div className="mt-4 flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onDone}>Cancel</Button><Button type="submit" variant="brand" disabled={!ok} loading={save.isPending}>{tag ? 'Save' : 'Create'}</Button></div>
      </div>
    </form>
  )
}

export function Tags({ g }: { g: GuildDetail }) {
  const { data, isLoading } = useTags(g.guild.id)
  const [q, setQ] = useState('')
  const [params, setParams] = useSearchParams()
  const [editing, setEditing] = useState<Tag | null | 'new'>(null)
  const del = useAction(g.guild.id, (name: string) => api(`/api/guilds/${g.guild.id}/tags/${encodeURIComponent(name)}`, { method: 'DELETE' }), [keys.tags(g.guild.id)], (_r, name) => toast.success(`Deleted “${name}”`))
  // ?new=1 and ?edit=name (from the command palette) open the editor.
  useEffect(() => {
    if (params.get('new')) { setEditing('new'); setParams({}, { replace: true }) }
    const name = params.get('edit')
    if (name && data) { setEditing(data.items.find((t) => t.name === name) ?? null); setParams({}, { replace: true }) }
  }, [params, data, setParams])
  const items = useMemo(() => (data?.items ?? []).filter((t) => !q || t.name.includes(q.toLowerCase()) || t.content.toLowerCase().includes(q.toLowerCase())), [data, q])
  const top = Math.max(1, ...(data?.items ?? []).map((t) => t.uses))
  return (
    <>
      <PageHeader icon={<TagsIcon />} title="Saved replies" description="Answers to the questions you get every day. Anyone can post one with /tag; moderators write them here or with /tag-edit."
        actions={<Button variant="brand" onClick={() => setEditing('new')}><Plus />New saved reply</Button>} />
      <div className="relative mb-4 max-w-sm">
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search saved replies" className="pl-9" />
      </div>
      {isLoading ? <div className="grid gap-3 sm:grid-cols-2">{Array.from({ length: 4 }, (_, k) => <Skeleton key={k} className="h-40 rounded-2xl" />)}</div>
        : !data?.items.length ? <Card><EmptyState icon={<TagsIcon />} title="No saved replies yet" action={<Button variant="brand" onClick={() => setEditing('new')}><Plus />Write the first one</Button>}>Save the rules, an FAQ or a link you share a lot.</EmptyState></Card>
        : !items.length ? <p className="py-10 text-center text-sm text-muted-foreground">Nothing matches “{q}”.</p>
        : (
          <motion.ul layout className="grid gap-3 sm:grid-cols-2">
            <AnimatePresence initial={false}>
              {items.map((t) => (
                <motion.li key={t.name} layout initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} transition={{ type: 'spring', stiffness: 350, damping: 30 }}>
                  <Card className="group flex h-full flex-col p-5">
                    <div className="flex items-center gap-2">
                      <Kbd className="h-6 px-2 text-xs text-foreground">{t.name}</Kbd>
                      <span className="ml-auto flex gap-0.5 opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                        <Button variant="ghost" size="icon-sm" aria-label="Copy command" onClick={() => { void navigator.clipboard.writeText(`/tag name:${t.name}`); toast('Copied', { description: `/tag name:${t.name}` }) }}><Copy /></Button>
                        <Button variant="ghost" size="icon-sm" aria-label="Edit" onClick={() => setEditing(t)}><Pencil /></Button>
                        <Confirm title={`Delete “${t.name}”?`} description="People won’t be able to post it any more." action="Delete" onConfirm={() => del.mutate(t.name)}
                          trigger={<Button variant="ghost" size="icon-sm" aria-label="Delete" className="hover:text-danger"><Trash2 /></Button>} />
                      </span>
                    </div>
                    <p className="mt-3 line-clamp-4 flex-1 break-words text-sm text-muted-foreground">{renderMarkdown(t.content, { channel: (id) => g.channels.find((c) => c.id === id)?.name ?? 'channel' })}</p>
                    <div className="mt-4">
                      <div className="mb-1.5 flex items-center justify-between text-xs text-muted-foreground"><span className="tabular">{t.uses.toLocaleString()} {t.uses === 1 ? 'use' : 'uses'}</span><span className="flex items-center gap-1">by <PersonChip person={data.people[t.author_id]} id={t.author_id} /> · {ago(t.updated_at)}</span></div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-muted"><motion.div className="h-full rounded-full bg-brand" initial={{ width: 0 }} animate={{ width: `${(t.uses / top) * 100}%` }} transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }} /></div>
                    </div>
                  </Card>
                </motion.li>
              ))}
            </AnimatePresence>
          </motion.ul>
        )}
      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        {editing !== null && <DialogContent wide title={editing === 'new' ? 'New saved reply' : `Edit “${editing.name}”`} description="Renaming keeps its uses."><Editor g={g} tag={editing === 'new' ? null : editing} onDone={() => setEditing(null)} /></DialogContent>}
      </Dialog>
    </>
  )
}
