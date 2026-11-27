import { AlarmClock, Ban, BellRing, Eraser, Flag, FlagOff, Gavel, Hand, ListChecks, Settings2, Tag, Timer, TimerOff, TriangleAlert, UserMinus, UserPlus, type LucideIcon } from 'lucide-react'
import type { Activity, People } from './api'

type Tone = 'primary' | 'success' | 'warning' | 'danger' | 'info' | 'muted'

/** How each kind of activity reads in the feed. `who`/`whom` are the actor's and target's names. */
export const KINDS: Record<string, { label: string; icon: LucideIcon; tone: Tone; group: 'members' | 'moderation' | 'reports' | 'community' | 'setup'; text: (who: string, whom: string, detail: string) => string }> = {
  join: { label: 'Joined', icon: UserPlus, tone: 'success', group: 'members', text: (_w, t) => `${t} joined the server` },
  leave: { label: 'Left', icon: UserMinus, tone: 'muted', group: 'members', text: (_w, t) => `${t} left the server` },
  welcome: { label: 'Welcomed', icon: Hand, tone: 'primary', group: 'members', text: (_w, t) => `Envoy welcomed ${t}` },
  warn: { label: 'Warning', icon: TriangleAlert, tone: 'warning', group: 'moderation', text: (w, t, d) => `${w} warned ${t}${d ? ` · ${d}` : ''}` },
  timeout: { label: 'Timeout', icon: Timer, tone: 'warning', group: 'moderation', text: (w, t, d) => `${w} timed out ${t}${d ? ` · ${d}` : ''}` },
  untimeout: { label: 'Timeout lifted', icon: TimerOff, tone: 'success', group: 'moderation', text: (w, t) => `${w} lifted ${t}’s timeout` },
  kick: { label: 'Kick', icon: Gavel, tone: 'danger', group: 'moderation', text: (w, t, d) => `${w} kicked ${t}${d ? ` · ${d}` : ''}` },
  ban: { label: 'Ban', icon: Ban, tone: 'danger', group: 'moderation', text: (w, t, d) => `${w} banned ${t}${d ? ` · ${d}` : ''}` },
  'warnings-cleared': { label: 'Warnings cleared', icon: Eraser, tone: 'success', group: 'moderation', text: (w, t, d) => `${w} cleared ${d} warning${d === '1' ? '' : 's'} of ${t}` },
  report: { label: 'Report', icon: Flag, tone: 'danger', group: 'reports', text: (w, t, d) => `${w} reported a message by ${t}${d ? ` · ${d}` : ''}` },
  'report-handled': { label: 'Report handled', icon: FlagOff, tone: 'success', group: 'reports', text: (w, _t, d) => `${w} handled report ${d}` },
  tag: { label: 'Tag', icon: Tag, tone: 'info', group: 'community', text: (w, _t, d) => `${w} posted the “${d}” tag` },
  remind: { label: 'Reminder set', icon: AlarmClock, tone: 'info', group: 'community', text: (w, _t, d) => `${w} set a reminder for ${d}` },
  reminded: { label: 'Reminder sent', icon: BellRing, tone: 'info', group: 'community', text: (_w, t) => `Envoy reminded ${t}` },
  roles: { label: 'Roles picked', icon: ListChecks, tone: 'primary', group: 'community', text: (w, _t, d) => `${w} ${d}` },
  rolemenu: { label: 'Role menu', icon: ListChecks, tone: 'primary', group: 'setup', text: (w, _t, d) => `${w} posted role menu “${d}”` },
  settings: { label: 'Settings', icon: Settings2, tone: 'muted', group: 'setup', text: (w, _t, d) => `${w} changed ${d}` },
}

export const MOD_KINDS = ['warn', 'timeout', 'untimeout', 'kick', 'ban', 'warnings-cleared', 'report', 'report-handled']

export const TONES: Record<Tone, string> = {
  primary: 'text-primary bg-primary/12 ring-primary/25',
  success: 'text-success bg-success/12 ring-success/25',
  warning: 'text-warning bg-warning/12 ring-warning/25',
  danger: 'text-danger bg-danger/12 ring-danger/25',
  info: 'text-info bg-info/12 ring-info/25',
  muted: 'text-muted-foreground bg-muted ring-border',
}

export function describe(a: Activity, people: People) {
  const k = KINDS[a.kind] ?? { label: a.kind, icon: Settings2, tone: 'muted' as Tone, group: 'setup' as const, text: () => a.kind }
  const name = (id: string | null) => (id ? people[id]?.name ?? 'someone' : 'someone')
  return { ...k, sentence: k.text(name(a.actor_id), name(a.target_id), a.detail) }
}
