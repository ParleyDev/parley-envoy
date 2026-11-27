/**
 * Enough of Parley's message formatting to preview what Envoy will post: **bold**, *italic*, __underline__,
 * ~~strike~~, `code`, links, and mentions of people (<@id>), channels (<#id>) and roles (<@&id>).
 */
import type { ReactNode } from 'react'

export interface MentionNames { user?: (id: string) => string; channel?: (id: string) => string; role?: (id: string) => { name: string; color: string | null } }

const RULES: [RegExp, (m: RegExpExecArray, inner: (s: string) => ReactNode[], names: MentionNames, key: number) => ReactNode][] = [
  [/^`([^`]+)`/, (m, _i, _n, k) => <code key={k} className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]">{m[1]}</code>],
  [/^\*\*([\s\S]+?)\*\*/, (m, inner, _n, k) => <strong key={k} className="font-semibold">{inner(m[1]!)}</strong>],
  [/^__([\s\S]+?)__/, (m, inner, _n, k) => <u key={k}>{inner(m[1]!)}</u>],
  [/^~~([\s\S]+?)~~/, (m, inner, _n, k) => <s key={k}>{inner(m[1]!)}</s>],
  [/^(?:\*([^*\n]+)\*|_([^_\n]+)_)/, (m, inner, _n, k) => <em key={k}>{inner((m[1] ?? m[2])!)}</em>],
  [/^<@&([\w-]+)>/, (m, _i, n, k) => {
    const r = n.role?.(m[1]!) ?? { name: 'role', color: null }
    return <span key={k} className="rounded px-1 font-medium" style={{ color: r.color ?? undefined, background: r.color ? `${r.color}26` : 'color-mix(in oklch, var(--primary) 18%, transparent)' }}>@{r.name}</span>
  }],
  [/^<@!?([\w-]+)>/, (m, _i, n, k) => <span key={k} className="rounded bg-primary/15 px-1 font-medium text-primary">@{n.user?.(m[1]!) ?? 'someone'}</span>],
  [/^<#([\w-]+)>/, (m, _i, n, k) => <span key={k} className="rounded bg-primary/15 px-1 font-medium text-primary">#{n.channel?.(m[1]!) ?? 'channel'}</span>],
  [/^https?:\/\/[^\s<]+[^\s<.,:;"')\]]/, (m, _i, _n, k) => <a key={k} href={m[0]} target="_blank" rel="noreferrer" className="text-info hover:underline">{m[0]}</a>],
]

export function renderMarkdown(text: string, names: MentionNames = {}): ReactNode[] {
  let key = 0
  const inner = (s: string): ReactNode[] => {
    const out: ReactNode[] = []
    let plain = ''
    let rest = s
    const flush = () => { if (plain) { out.push(plain); plain = '' } }
    outer: while (rest.length) {
      for (const [re, make] of RULES) {
        const m = re.exec(rest)
        if (m) { flush(); out.push(make(m, inner, names, key++)); rest = rest.slice(m[0].length); continue outer }
      }
      if (rest[0] === '\n') { flush(); out.push(<br key={key++} />); rest = rest.slice(1); continue }
      plain += rest[0]; rest = rest.slice(1)
    }
    flush()
    return out
  }
  return inner(text)
}
