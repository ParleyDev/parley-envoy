/** The dashboard's API (served by Envoy itself), and the shapes it returns. */

export class ApiError extends Error {
  readonly status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(path, {
    method: init.method ?? 'GET',
    credentials: 'same-origin',
    headers: { ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(init.method && init.method !== 'GET' ? { 'X-Envoy': '1' } : {}) },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  })
  if (res.status === 204) return null as T
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new ApiError(res.status, data?.error ?? res.statusText)
  return data as T
}

export interface Me { id: string; username: string; display_name: string; avatar_url?: string | null }
export interface SessionInfo { user: Me | null; bot: { id: string; name: string; avatar_url: string | null }; invite_url: string; parley_url: string }
export interface GuildSummary { id: string; name: string; icon_url: string | null; owner: boolean; envoy: boolean; manageable: boolean | null; invite_url: string | null }
export interface Person { id: string; name: string; username: string; avatar_url: string | null; left?: boolean }
export type People = Record<string, Person>

export interface Settings { log_channel: string | null; welcome_channel: string | null; welcome_message: string; default_welcome: string }
export interface ChannelInfo { id: string; name: string; kind: string; position: number; parent_id: string | null }
export interface RoleInfo { id: string; name: string; color: string | null; position: number; managed: boolean; problem: string | null; above_bot: boolean }
export interface GuildDetail {
  guild: { id: string; name: string; icon_url: string | null; owner_id: string; member_count: number }
  settings: Settings
  channels: ChannelInfo[]
  categories: { id: string; name: string }[]
  roles: RoleInfo[]
  bot: { id: string; name: string; avatar_url: string | null; role_id: string | null; top_position: number }
  me: { permissions: string; manage_messages: boolean; moderate: boolean; manage_roles: boolean }
  counts: { open_reports: number; tags: number; reminders: number; role_menus: number }
  blocked_roles: string[]
  /** The server's own emojis, for reaction role menus: `token` is what a reaction uses. */
  emojis: GuildEmoji[]
  invite_url: string
  parley_url: string
}

export interface Activity { id: number; guild_id: string; kind: string; actor_id: string | null; target_id: string | null; detail: string; created_at: number }
export interface Report {
  id: number; channel_id: string; channel_name: string | null; message_id: string; author_id: string; reporter_id: string; reason: string; excerpt: string | null
  created_at: number; handled_by: string | null; outcome: string | null; handled_at: number | null; link: string
}
export interface Tag { name: string; content: string; author_id: string; updated_at: number; uses: number }
export interface Reminder { id: number; user_id: string; channel_id: string; channel_name: string | null; text: string; due_at: number; created_at: number | null }
export interface GuildEmoji { id: string; name: string; token: string; url: string | null }
/** `kind` 'reactions': `emojis[i]` gives `roles[i]`. `max_picks`: how many of its roles one person may hold (0 = any). */
export interface RoleMenu { id: number; channel_id: string; channel_name: string | null; message_id: string; title: string; description: string; roles: string[]; kind: 'select' | 'reactions'; max_picks: number; emojis: string[]; created_by: string; created_at: number; link: string }
export interface List<T> { items: T[]; people: People }
