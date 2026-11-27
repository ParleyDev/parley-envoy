import { Braces, Eye, Hand, Hash, RotateCcw, Send } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { MessagePreview, PageHeader, SaveBar } from '@/components/bits'
import { Button } from '@/components/ui/button'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { Hint, Label, Switch, Textarea } from '@/components/ui/form'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/overlay'
import { ChannelSelect } from '@/components/ui/select'
import { api, type GuildDetail } from '@/lib/api'
import { useSaveSettings, useSession } from '@/lib/queries'

const PLACEHOLDERS = [
  { key: '{user}', text: 'Mentions them' },
  { key: '{name}', text: 'Their name' },
  { key: '{server}', text: 'The server’s name' },
]

export function Welcome({ g }: { g: GuildDetail }) {
  const save = useSaveSettings(g.guild.id)
  const { data: session } = useSession()
  const saved = { channel: g.settings.welcome_channel, message: g.settings.welcome_message }
  const [channel, setChannel] = useState(saved.channel)
  const [message, setMessage] = useState(saved.message)
  const [enabled, setEnabled] = useState(!!saved.channel)
  const [testing, setTesting] = useState(false)
  const box = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { setChannel(saved.channel); setMessage(saved.message); setEnabled(!!saved.channel) }, [saved.channel, saved.message])

  const nextChannel = enabled ? channel : null
  const dirty = nextChannel !== saved.channel || message !== saved.message
  const reset = () => { setChannel(saved.channel); setMessage(saved.message); setEnabled(!!saved.channel) }
  const submit = () => {
    if (enabled && !channel) return toast.error('Pick a channel for welcomes, or switch them off.')
    save.mutate({ welcome_channel: nextChannel, welcome_message: message }, { onSuccess: () => toast.success('Welcome settings saved') })
  }
  const insert = (text: string) => {
    const el = box.current
    if (!el) return setMessage((m) => m + text)
    const [a, b] = [el.selectionStart, el.selectionEnd]
    const next = message.slice(0, a) + text + message.slice(b)
    setMessage(next)
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(a + text.length, a + text.length) })
  }
  const test = async () => {
    setTesting(true)
    try { await api(`/api/guilds/${g.guild.id}/welcome/test`, { method: 'POST' }); toast.success('Sent! Check the welcome channel.', { description: 'It greets you, as if you’d just joined.' }) }
    catch (e) { toast.error((e as Error).message) } finally { setTesting(false) }
  }
  const channelName = (id: string) => g.channels.find((c) => c.id === id)?.name ?? 'channel'
  const me = session?.user

  return (
    <>
      <PageHeader icon={<Hand />} title="Welcome" description="Greet people the moment they join. Envoy posts this in the channel you pick." />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Welcome new members" description="Needs the Server Members intent switched on for the app." action={<Switch checked={enabled} onCheckedChange={setEnabled} aria-label="Welcomes on" />} />
          <CardBody className="space-y-5">
            <div className={enabled ? '' : 'pointer-events-none opacity-50'}>
              <Label htmlFor="welcome-channel">Channel</Label>
              <ChannelSelect id="welcome-channel" value={channel} onChange={setChannel} channels={g.channels} categories={g.categories} />
            </div>
            <div className={enabled ? '' : 'pointer-events-none opacity-50'}>
              <div className="flex items-center justify-between"><Label htmlFor="welcome-message">Message</Label><span className="text-xs text-muted-foreground tabular">{message.length}/1000</span></div>
              <Textarea id="welcome-message" ref={box} value={message} maxLength={1000} onChange={(e) => setMessage(e.target.value)} rows={5} />
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <Braces className="mr-0.5 size-3.5 text-muted-foreground" />
                {PLACEHOLDERS.map((p) => <button key={p.key} type="button" onClick={() => insert(p.key)} title={p.text} className="rounded-md border bg-muted/60 px-2 py-0.5 font-mono text-xs transition hover:border-primary/40 hover:bg-primary/10 hover:text-primary">{p.key}</button>)}
                <Menu>
                  <MenuTrigger asChild><button type="button" className="flex items-center gap-0.5 rounded-md border bg-muted/60 px-2 py-0.5 text-xs transition hover:border-primary/40 hover:bg-primary/10 hover:text-primary"><Hash className="size-3" />channel</button></MenuTrigger>
                  <MenuContent align="start" className="max-h-72 overflow-y-auto">{g.channels.map((c) => <MenuItem key={c.id} onSelect={() => insert(`<#${c.id}>`)}><Hash />{c.name}</MenuItem>)}</MenuContent>
                </Menu>
                {message !== g.settings.default_welcome && <button type="button" onClick={() => setMessage(g.settings.default_welcome)} className="ml-auto flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"><RotateCcw className="size-3" />Default</button>}
              </div>
              <Hint>**bold**, *italic*, __underline__ and emoji work, as in Parley.</Hint>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader icon={<Eye />} title="Preview" description="What a new member sees." action={<Button variant="outline" size="sm" onClick={test} loading={testing} disabled={!saved.channel || dirty}><Send />Send a test</Button>} />
          <CardBody>
            <div className="rounded-xl bg-muted/40 p-3">
              <p className="mb-2 flex items-center gap-1 px-1 text-xs font-medium text-muted-foreground"># {nextChannel ? channelName(nextChannel) : 'no channel'}</p>
              <MessagePreview bot={g.bot} content={(message || g.settings.default_welcome).replaceAll('{user}', `<@${me?.id ?? 'you'}>`).replaceAll('{name}', me?.display_name ?? 'Robin').replaceAll('{server}', g.guild.name)} names={{ user: () => me?.display_name ?? 'Robin', channel: channelName, role: (id) => g.roles.find((r) => r.id === id) ?? { name: 'role', color: null } }} />
            </div>
            {!enabled && <p className="mt-3 text-sm text-muted-foreground">Welcomes are off, so nothing is posted when people join.</p>}
            {dirty && saved.channel && <p className="mt-3 text-xs text-muted-foreground">Save first to send a test of the new message.</p>}
          </CardBody>
        </Card>
      </div>
      <SaveBar show={dirty} saving={save.isPending} onSave={submit} onReset={reset} />
    </>
  )
}
