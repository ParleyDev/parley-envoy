/**
 * What the dashboard needs to know about servers, fetched with the bot's token and kept for a short while: the server,
 * its roles, channels and members, and from those what a person may do there.
 *
 * Parley doesn't give an app the signed-in person's permissions in each server, so they're worked out here the way
 * Parley does: the owner may do anything; otherwise @everyone's permissions (the role whose id is the server's) plus
 * those of each of their roles, and Administrator means everything.
 */
import type { Context } from '../bot.ts'
import { ApiError } from '../parley/rest.ts'
import { has, Permissions } from '../parley/permissions.ts'
import type { Channel, Guild, Member, Role, User } from '../parley/types.ts'
import { absoluteUrl } from '../util.ts'

/** A channel's permission override for a role (or @everyone, whose id is the server's) or a member. */
interface Overwrite { id: string; kind: 'role' | 'member'; allow: string | number; deny: string | number }

export interface Person { id: string; name: string; username: string; avatar_url: string | null; left?: boolean }

export class Directory {
  private readonly ctx: Context
  private readonly cache = new Map<string, { at: number; value: Promise<unknown> }>()

  constructor(ctx: Context) { this.ctx = ctx }

  /** One fetch at a time per key; a failed one isn't kept. */
  private cached<T>(key: string, ttl: number, load: () => Promise<T>): Promise<T> {
    const hit = this.cache.get(key)
    if (hit && Date.now() - hit.at < ttl) return hit.value as Promise<T>
    const value = load()
    this.cache.set(key, { at: Date.now(), value })
    value.catch(() => { if (this.cache.get(key)?.value === value) this.cache.delete(key) })
    return value
  }

  /** Forget what's cached about a server (something changed there), or everything. */
  invalidate(guildId?: string) {
    if (!guildId) return this.cache.clear()
    for (const key of this.cache.keys()) if (key.includes(guildId)) this.cache.delete(key)
    this.cache.delete('bot-guilds')
  }

  /** The servers Envoy is in. */
  botGuilds() { return this.cached('bot-guilds', 15_000, () => this.ctx.rest.get<Guild[]>('/guilds')) }
  guild(id: string) { return this.cached(`guild:${id}`, 60_000, () => this.ctx.rest.get<Guild>(`/guilds/${id}`)) }
  roles(id: string) { return this.cached(`roles:${id}`, 30_000, () => this.ctx.rest.get<Role[]>(`/guilds/${id}/roles`)) }
  channels(id: string) { return this.cached(`channels:${id}`, 30_000, () => this.ctx.rest.get<Channel[]>(`/guilds/${id}/channels`)) }
  members(id: string) { return this.cached(`members:${id}`, 30_000, () => this.ctx.rest.get<Member[]>(`/guilds/${id}/members`)) }

  async isIn(guildId: string) { return (await this.botGuilds()).some((g) => g.id === guildId) }

  /** Someone's permissions in a server as a decimal string (Administrator for the owner), or null if not a member. */
  async permissions(guildId: string, userId: string): Promise<string | null> {
    const [guild, roles, members] = await Promise.all([this.guild(guildId), this.roles(guildId), this.members(guildId)])
    if (guild.owner_id === userId) return String(Permissions.ADMINISTRATOR)
    const member = members.find((m) => m.user_id === userId)
    if (!member) return null
    let p = 0n
    for (const r of roles) if (r.id === guildId || member.roles.includes(r.id)) p |= BigInt(r.permissions)
    return String(p)
  }

  /**
   * Someone's permissions in one channel: the server's, then the channel's overrides for @everyone, their roles and
   * them, the way Parley works it out. Without View Channel, none. Null if they aren't a member.
   */
  async channelPermissions(guildId: string, channelId: string, userId: string): Promise<string | null> {
    const base = await this.permissions(guildId, userId)
    if (base === null) return null
    if (has(base, Permissions.ADMINISTRATOR)) return base
    const [channels, members] = await Promise.all([this.channels(guildId), this.members(guildId)])
    const channel = channels.find((c) => c.id === channelId) as (Channel & { overwrites?: Overwrite[] }) | undefined
    if (!channel) return null
    const mine = members.find((m) => m.user_id === userId)?.roles ?? []
    const over = channel.overwrites ?? []
    let p = BigInt(base)
    const apply = (o: Overwrite | undefined) => { if (o) p = (p & ~BigInt(o.deny)) | BigInt(o.allow) }
    apply(over.find((o) => o.id === guildId))
    let allow = 0n, deny = 0n
    for (const o of over) if (o.kind === 'role' && o.id !== guildId && mine.includes(o.id)) { allow |= BigInt(o.allow); deny |= BigInt(o.deny) }
    p = (p & ~deny) | allow
    apply(over.find((o) => o.kind === 'member' && o.id === userId))
    return has(String(p), Permissions.VIEW_CHANNEL) ? String(p) : '0'
  }

  /** The highest position among someone's roles (0: only @everyone). */
  async topPosition(guildId: string, userId: string): Promise<number> {
    const [roles, members] = await Promise.all([this.roles(guildId), this.members(guildId)])
    const mine = members.find((m) => m.user_id === userId)?.roles ?? []
    return Math.max(0, ...roles.filter((r) => mine.includes(r.id)).map((r) => r.position))
  }

  /** Names and pictures for people, by id: members as the server knows them, anyone else from their profile. */
  async people(guildId: string, ids: Iterable<string | null | undefined>): Promise<Record<string, Person>> {
    const members = await this.members(guildId)
    const out: Record<string, Person> = {}
    for (const id of new Set([...ids].filter((x): x is string => !!x))) {
      const m = members.find((x) => x.user_id === id)
      if (m) { out[id] = { id, name: m.nickname || m.display_name, username: m.username, avatar_url: absoluteUrl(this.ctx.config.url, m.avatar_url) }; continue }
      try {
        const u = await this.cached(`user:${id}`, 600_000, () => this.ctx.rest.get<User>(`/users/${id}`))
        out[id] = { id, name: u.display_name, username: u.username, avatar_url: absoluteUrl(this.ctx.config.url, u.avatar_url), left: true }
      } catch (err) {
        if (!(err instanceof ApiError)) throw err
        out[id] = { id, name: 'Unknown user', username: '', avatar_url: null, left: true }
      }
    }
    return out
  }
}
