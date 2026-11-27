/**
 * The bit of glue every feature shares: what a feature can declare (commands, buttons and menus, forms, gateway
 * events, timers), a context with the API client and storage, and the dispatcher that routes interactions to them.
 */
import type { Config } from './config.ts'
import { Interaction } from './parley/interaction.ts'
import { permissionName } from './parley/permissions.ts'
import { ApiError, type Rest } from './parley/rest.ts'
import type { CommandDefinition, Embed, Guild, InteractionPayload, Member, MessageData, Role, User } from './parley/types.ts'
import type { Store } from './store.ts'

export interface Command extends CommandDefinition {
  run(i: Interaction): Promise<unknown>
  /** Suggestions while someone types into an option marked `autocomplete`. */
  autocomplete?(i: Interaction): Promise<unknown>
}

type Handler = (i: Interaction) => Promise<unknown>

export interface Feature {
  commands?: Command[]
  /** Buttons and menus, by the first part of their custom_id (before the first ':'). */
  components?: Record<string, Handler>
  /** Forms, by the first part of their custom_id. */
  forms?: Record<string, Handler>
  /** Gateway events by type, e.g. GUILD_MEMBER_ADD. */
  events?: Record<string, (data: any) => Promise<unknown>>
  /** Runs once the bot is connected (start timers here). */
  start?(): void
}

/** A problem to tell the person about (shown only to them), rather than a crash. */
export class UserError extends Error {}

export interface Context {
  config: Config
  rest: Rest
  store: Store
  /** The bot's own user. */
  me: User
  appId: string
}

export function requirePermission(i: Interaction, perm: bigint) {
  if (!i.guildId) throw new UserError('That only works in a server.')
  if (!i.can(perm)) throw new UserError(`You need the **${permissionName(perm)}** permission for that.`)
}

/** A link to a message, for log entries. */
export function messageLink(ctx: Context, guildId: string | null, channelId: string, messageId: string) {
  return `${ctx.config.url}/channels/${guildId ?? '@me'}/${channelId}?message=${messageId}`
}

/** Post to the server's mod log channel, if it has one. Returns false when there's none or it couldn't post. */
export async function modLog(ctx: Context, guildId: string, msg: MessageData): Promise<boolean> {
  const channel = ctx.store.settings(guildId).log_channel
  if (!channel) return false
  try {
    await ctx.rest.post(`/channels/${channel}/messages`, msg)
    return true
  } catch (err) {
    console.warn(`[log] couldn't post to the log channel of ${guildId}:`, (err as Error).message)
    return false
  }
}

export const Colors = { info: 0x5865f2, ok: 0x3ba55d, warn: 0xfaa61a, danger: 0xed4245 } as const

export function embed(e: Embed): Embed { return { color: Colors.info, ...e } }

/**
 * Whether `actor` may act on `target` in a server: the owner outranks everyone; otherwise the actor's highest role
 * must sit above the target's. Parley checks the bot's own rank; this stops someone using the bot on people above them.
 * Returns what's wrong, or null.
 */
export async function rankProblem(ctx: Context, guildId: string, actorId: string, targetId: string): Promise<string | null> {
  if (targetId === actorId) return "You can't do that to yourself."
  if (targetId === ctx.me.id) return "I can't do that to myself."
  const [guild, roles, members] = await Promise.all([
    ctx.rest.get<Guild>(`/guilds/${guildId}`),
    ctx.rest.get<Role[]>(`/guilds/${guildId}/roles`),
    ctx.rest.get<Member[]>(`/guilds/${guildId}/members`),
  ])
  const target = members.find((m) => m.user_id === targetId)
  if (!target) return "They aren't in this server."
  if (targetId === guild.owner_id) return "Nobody can do that to the server's owner."
  if (actorId === guild.owner_id) return null
  const top = (userId: string) => {
    const mine = members.find((m) => m.user_id === userId)?.roles ?? []
    return Math.max(0, ...roles.filter((r) => mine.includes(r.id)).map((r) => r.position))
  }
  if (top(targetId) >= top(actorId)) return 'Their highest role is the same as or above yours.'
  return null
}

/** Route interactions to features, and turn failures into a short, private explanation. */
export class Dispatcher {
  private readonly commands = new Map<string, Command>()
  private readonly components = new Map<string, Handler>()
  private readonly forms = new Map<string, Handler>()
  private readonly ctx: Context

  constructor(ctx: Context, features: Feature[]) {
    this.ctx = ctx
    for (const f of features) {
      for (const c of f.commands ?? []) this.commands.set(c.name, c)
      for (const [k, h] of Object.entries(f.components ?? {})) this.components.set(k, h)
      for (const [k, h] of Object.entries(f.forms ?? {})) this.forms.set(k, h)
    }
  }

  /** What to register with Parley: the definitions without the handlers. */
  definitions(): CommandDefinition[] {
    return [...this.commands.values()].map(({ type, name, description, options }) => ({
      type: type ?? 1,
      name,
      ...(type && type !== 1 ? {} : { description: description ?? '', options: options ?? [] }),
    }))
  }

  async handle(payload: InteractionPayload) {
    const i = new Interaction(payload, this.ctx.rest)
    const prefix = i.args[0]
    const handler: Handler | undefined =
      payload.type === 2 ? this.commands.get(payload.data.name ?? '')?.run
      : payload.type === 4 ? this.commands.get(payload.data.name ?? '')?.autocomplete
      : payload.type === 3 ? this.components.get(prefix)
      : payload.type === 5 ? this.forms.get(prefix)
      : undefined
    if (!handler) {
      if (payload.type === 4) await i.suggest([])
      else await i.reply("I don't know that one any more. It may be from an older version of me.", { ephemeral: true })
      return
    }
    try {
      await handler(i)
    } catch (err) {
      if (payload.type === 4) return
      const text = explain(err)
      if (!(err instanceof UserError)) console.error(`[interaction] ${payload.data.name ?? payload.data.custom_id} failed:`, err)
      try { await i.respond(text, { ephemeral: true }) } catch { /* the interaction may have expired */ }
    }
  }
}

function explain(err: unknown): string {
  if (err instanceof UserError) return err.message
  if (err instanceof ApiError) {
    if (err.status === 403) return "Parley didn't let me do that. My role may need that permission, or to sit above theirs (Server Settings → Roles)."
    if (err.status === 404) return "I couldn't find that. It may have been deleted, or I can't see it."
    return `Parley said: ${err.message}`
  }
  return 'Something went wrong on my side. Please try again.'
}
