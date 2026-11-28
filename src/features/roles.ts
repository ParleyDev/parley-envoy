/**
 * /rolemenu: post a menu people use to give themselves roles (pronouns, games, pings…).
 *
 * Two styles: a select menu, or reaction roles (people react with an emoji to get its role and take the reaction off
 * to give it back). Either can limit how many of its roles one person holds: any number, just one (picking another
 * swaps it), or up to a number.
 *
 * Shows: role options; a bot posting a message with a select menu; reacting to its own message; gateway reaction
 * events; removing someone's reaction (Manage Messages); changing someone's roles; refusing to hand out roles with
 * moderator powers; editing a posted menu's embed, menu and reactions later (from the dashboard) with PATCH.
 */
import { Colors, embed, requirePermission, UserError, type Context, type Feature } from '../bot.ts'
import { hasAny, Permissions, RISKY } from '../parley/permissions.ts'
import type { Guild, Member, Message, MessageData, Role, SelectMenu } from '../parley/types.ts'
import type { RoleMenu } from '../store.ts'

const SLOTS = ['role1', 'role2', 'role3', 'role4', 'role5', 'role6', 'role7', 'role8']
/** A menu holds up to 25 options; the command has 8 slots, the dashboard can offer more. */
export const MAX_MENU_ROLES = 25

/** Why a role can't go in a self-serve menu, or null if it can. */
export function roleProblem(guildId: string, role: Role): string | null {
  if (role.id === guildId || role.name === '@everyone') return 'Everyone has @everyone already.'
  if (role.managed_app_id) return `**${role.name}** belongs to an app and can't be given to people.`
  // A self-serve menu must never hand out moderator powers.
  if (hasAny(role.permissions, RISKY)) return `**${role.name}** has moderator or admin powers, so I won't put it in a menu anyone can use.`
  return null
}

/**
 * The roles, checked and in the order given. `by` may only offer roles below their own highest role (the owner may
 * offer any), as Parley would let them hand out themselves: a menu mustn't be a way round the role order.
 */
async function checkedRoles(ctx: Context, guildId: string, ids: string[], by: string): Promise<Role[]> {
  const unique = [...new Set(ids)]
  if (!unique.length) throw new UserError('Pick at least one role.')
  if (unique.length > MAX_MENU_ROLES) throw new UserError(`A menu holds up to ${MAX_MENU_ROLES} roles.`)
  const [all, guild, members] = await Promise.all([
    ctx.rest.get<Role[]>(`/guilds/${guildId}/roles`),
    ctx.rest.get<Guild>(`/guilds/${guildId}`),
    ctx.rest.get<Member[]>(`/guilds/${guildId}/members`),
  ])
  const mine = members.find((m) => m.user_id === by)?.roles ?? []
  const top = guild.owner_id === by ? Infinity : Math.max(0, ...all.filter((r) => mine.includes(r.id)).map((r) => r.position))
  return unique.map((id) => {
    const role = all.find((r) => r.id === id)
    if (!role) throw new UserError("One of those roles doesn't exist any more.")
    const problem = roleProblem(guildId, role)
    if (problem) throw new UserError(problem)
    if (role.position >= top) throw new UserError(`**${role.name}** is at or above your highest role, so you can't offer it.`)
    return role
  })
}

/** A unicode emoji (no letters, digits or spaces, as Parley accepts) or a server emoji's `<:name:id>` token. */
const CUSTOM = /^<a?:[A-Za-z0-9_]{2,32}:[0-9a-f-]{36}>$/i
export function emojiProblem(e: string): string | null {
  if (CUSTOM.test(e)) return null
  if (!e || [...e].length > 8 || /[A-Za-z0-9\s]/.test(e)) return `“${e.slice(0, 20)}” isn't an emoji I can react with.`
  return null
}

/** How many roles one person may hold from a menu: 0 any number, else 1 up to one fewer than the menu offers. */
function picksLimit(max: unknown, count: number): number {
  const n = Math.floor(Number(max ?? 0))
  if (!Number.isFinite(n) || n < 0) throw new UserError('The pick limit must be a whole number.')
  return n >= count ? 0 : n
}

/** The line under the title when none is given, matching how the menu behaves. */
export function defaultDescription(kind: RoleMenu['kind'], max: number): string {
  if (kind === 'reactions') return max === 1 ? 'React to pick one. Reacting to another swaps it.' : max ? `React to pick up to ${max}. Remove a reaction to give that role back.` : 'React to get a role. Remove your reaction to give it back.'
  return max === 1 ? 'Pick one. Pick again to change it.' : max ? `Pick up to ${max}. Pick again to change them.` : 'Pick as many as you like. Pick again to change them.'
}

function menuMessage(kind: RoleMenu['kind'], title: string, description: string, roles: Role[], max: number, emojis: string[]): MessageData {
  if (kind === 'reactions') {
    // Like Discord's reaction-role posts: each emoji beside the role it gives, and how it works underneath.
    const lines = roles.map((r, n) => `${emojis[n]} ➜ <@&${r.id}>`).join('\n')
    return {
      embeds: [embed({ title, description: `${description ? `${description}\n\n` : ''}${lines}`, footer: { text: defaultDescription('reactions', max) }, color: Colors.info })],
      components: [],
    }
  }
  const menu: SelectMenu = {
    type: 3,
    custom_id: 'roles',
    placeholder: max === 1 ? 'Pick a role' : 'Pick roles',
    min_values: 0,
    max_values: max || roles.length,
    options: roles.map((r) => ({ label: r.name, value: r.id })),
  }
  return {
    embeds: [embed({ title, description: description || defaultDescription('select', max), color: Colors.info })],
    components: [{ type: 1, components: [menu] }],
  }
}

export interface MenuInput { title: string; description?: string; roles: string[]; kind?: RoleMenu['kind']; max?: number; emojis?: string[] }

function tidy(input: MenuInput) {
  const title = input.title.trim().slice(0, 256)
  if (!title) throw new UserError('Give the menu a title.')
  const kind = input.kind ?? 'select'
  if (kind !== 'select' && kind !== 'reactions') throw new UserError('A menu is a select menu or reactions.')
  return { title, kind, description: (input.description ?? '').trim().slice(0, 1000) }
}

/** One emoji per role, each one a real emoji (a server emoji must be this server's) and none twice. */
async function checkedEmojis(ctx: Context, guildId: string, emojis: string[] | undefined, count: number): Promise<string[]> {
  const list = (emojis ?? []).map((e) => String(e).trim())
  if (list.length !== count || list.some((e) => !e)) throw new UserError('Give every role an emoji.')
  for (const e of list) { const problem = emojiProblem(e); if (problem) throw new UserError(problem) }
  if (new Set(list).size !== list.length) throw new UserError('Use a different emoji for each role.')
  const custom = list.filter((e) => CUSTOM.test(e))
  if (custom.length) {
    const mine = new Set((await ctx.rest.get<{ id: string }[]>(`/guilds/${guildId}/emojis`)).map((e) => e.id))
    const foreign = custom.find((e) => !mine.has(e.slice(e.lastIndexOf(':') + 1, -1)))
    if (foreign) throw new UserError(`${foreign.replace(/^<a?(:[^:]+:).*$/, '$1')} isn't one of this server's emojis.`)
  }
  return list
}

const reactionPath = (channelId: string, messageId: string, emoji: string) => `/channels/${channelId}/messages/${messageId}/reactions/${encodeURIComponent(emoji)}`

/** Add Envoy's own reactions, in order, so people only have to click them. */
async function seed(ctx: Context, channelId: string, messageId: string, emojis: string[]) {
  for (const e of emojis) await ctx.rest.put(reactionPath(channelId, messageId, e))
}

/** Post a role menu and remember it. */
export async function postRoleMenu(ctx: Context, guildId: string, channelId: string, input: MenuInput, by: string) {
  const { title, description, kind } = tidy(input)
  const roles = await checkedRoles(ctx, guildId, input.roles, by)
  const max = picksLimit(input.max, roles.length)
  const emojis = kind === 'reactions' ? await checkedEmojis(ctx, guildId, input.emojis, roles.length) : []
  const msg = await ctx.rest.post<Message>(`/channels/${channelId}/messages`, menuMessage(kind, title, description, roles, max, emojis))
  if (kind === 'reactions') {
    try { await seed(ctx, channelId, msg.id, emojis) }
    catch (err) {
      // Half a menu is worse than none: take the message down and say why.
      await ctx.rest.delete(`/channels/${channelId}/messages/${msg.id}`).catch(() => {})
      throw new UserError(`I couldn't add the reactions (${(err as Error).message}). Check that I have **Add Reactions** in that channel.`)
    }
  }
  const id = ctx.store.addRoleMenu({ guild_id: guildId, channel_id: channelId, message_id: msg.id, title, description, roles: roles.map((r) => r.id), kind, max_picks: max, emojis, created_by: by })
  ctx.store.logActivity(guildId, 'rolemenu', { actor: by, detail: title })
  return { id, roles }
}

/** Change a posted menu in place: its title, text, roles, pick limit and (for reactions) emojis. Not its style. */
export async function editRoleMenu(ctx: Context, guildId: string, id: number, input: MenuInput, by: string) {
  const menu = ctx.store.roleMenu(id)
  if (!menu || menu.guild_id !== guildId) throw new UserError("I can't find that menu.")
  const { title, description, kind } = tidy({ ...input, kind: input.kind ?? menu.kind })
  if (kind !== menu.kind) throw new UserError("A menu's style can't change once it's posted. Post a new menu instead.")
  const roles = await checkedRoles(ctx, guildId, input.roles, by)
  const max = picksLimit(input.max ?? menu.max_picks, roles.length)
  const emojis = kind === 'reactions' ? await checkedEmojis(ctx, guildId, input.emojis, roles.length) : []
  await ctx.rest.patch(`/channels/${menu.channel_id}/messages/${menu.message_id}`, menuMessage(kind, title, description, roles, max, emojis))
  if (kind === 'reactions') {
    // Take back Envoy's reactions for emojis no longer offered, then add the new ones (they go at the end).
    for (const e of menu.emojis.filter((e) => !emojis.includes(e))) await ctx.rest.delete(reactionPath(menu.channel_id, menu.message_id, e)).catch(() => {})
    await seed(ctx, menu.channel_id, menu.message_id, emojis.filter((e) => !menu.emojis.includes(e)))
  }
  ctx.store.updateRoleMenu(id, { title, description, roles: roles.map((r) => r.id), max_picks: max, emojis })
  ctx.store.logActivity(guildId, 'rolemenu', { actor: by, detail: `${title} (edited)` })
}

/** Delete a menu's message and forget it (forget it anyway when the message is already gone). */
export async function deleteRoleMenu(ctx: Context, guildId: string, id: number) {
  const menu = ctx.store.roleMenu(id)
  if (!menu || menu.guild_id !== guildId) throw new UserError("I can't find that menu.")
  try { await ctx.rest.delete(`/channels/${menu.channel_id}/messages/${menu.message_id}`) }
  catch (err) { if ((err as { status?: number }).status !== 404) throw err }
  ctx.store.deleteRoleMenu(id)
}

export function roles(ctx: Context): Feature {
  const { rest } = ctx

  // Reactions on one menu by one person are handled one at a time, so quick clicks can't race each other.
  const queues = new Map<string, Promise<unknown>>()
  const inTurn = (key: string, job: () => Promise<unknown>) => {
    const next = (queues.get(key) ?? Promise.resolve()).then(job, job).catch((err) => console.error('[roles] reaction:', err))
    queues.set(key, next)
    void next.finally(() => { if (queues.get(key) === next) queues.delete(key) })
    return next
  }
  const memberRoles = async (guildId: string, userId: string) => (await rest.get<Member[]>(`/guilds/${guildId}/members`)).find((m) => m.user_id === userId)?.roles ?? null
  const unreact = (menu: RoleMenu, emoji: string, userId: string) => rest.delete(`${reactionPath(menu.channel_id, menu.message_id, emoji)}/${userId}`).catch(() => {})

  async function reacted(d: { message_id: string; user_id: string; emoji: string; burst?: boolean }, added: boolean) {
    if (d.user_id === ctx.me.id || d.burst) return
    const menu = ctx.store.roleMenuByMessage(d.message_id)
    if (!menu || menu.kind !== 'reactions') return
    const at = menu.emojis.indexOf(d.emoji)
    if (at < 0) return
    const role = menu.roles[at]
    await inTurn(`${menu.id}:${d.user_id}`, async () => {
      const current = await memberRoles(menu.guild_id, d.user_id)
      if (!current) return
      if (!added) {
        // Taking the reaction off gives the role back. (When Envoy took it off itself, the role is already gone.)
        if (!current.includes(role)) return
        await rest.patch(`/guilds/${menu.guild_id}/members/${d.user_id}`, { roles: current.filter((r) => r !== role) }, { reason: 'Reaction role' })
        ctx.store.logActivity(menu.guild_id, 'roles', { actor: d.user_id, detail: `removed a role (${menu.title})` })
        return
      }
      if (current.includes(role)) return
      const held = menu.roles.filter((r) => r !== role && current.includes(r))
      let next = [...current, role]
      let swapped: string[] = []
      if (menu.max_picks === 1 && held.length) {
        // Just one: picking another swaps it, and the old reaction comes off.
        next = next.filter((r) => !held.includes(r))
        swapped = held
      } else if (menu.max_picks > 1 && held.length >= menu.max_picks) {
        // At the limit: the new reaction comes off and nothing changes.
        await unreact(menu, d.emoji, d.user_id)
        ctx.store.logActivity(menu.guild_id, 'roles', { actor: d.user_id, detail: `already has ${menu.max_picks} roles from ${menu.title}` })
        return
      }
      try { await rest.patch(`/guilds/${menu.guild_id}/members/${d.user_id}`, { roles: next }, { reason: 'Reaction role' }) }
      catch (err) {
        // Usually the role sits above Envoy's: take the reaction off so it doesn't look like it worked.
        console.warn(`[roles] couldn't give a reaction role in ${menu.guild_id}:`, (err as Error).message)
        await unreact(menu, d.emoji, d.user_id)
        return
      }
      for (const r of swapped) await unreact(menu, menu.emojis[menu.roles.indexOf(r)], d.user_id)
      ctx.store.logActivity(menu.guild_id, 'roles', { actor: d.user_id, detail: `${swapped.length ? 'swapped to' : 'added'} a role (${menu.title})` })
    })
  }

  return {
    commands: [{
      name: 'rolemenu',
      description: 'Post a menu members can use to pick their own roles.',
      options: [
        { type: 3, name: 'title', description: 'What the menu is for, e.g. "Pick your pronouns"', required: true },
        ...SLOTS.map((name, n) => ({ type: 8 as const, name, description: n === 0 ? 'A role to offer' : 'Another role (optional)', required: n === 0 })),
        { type: 3, name: 'description', description: 'A line under the title' },
        { type: 3, name: 'style', description: 'A select menu (the default) or reactions people click', choices: [{ name: 'Select menu', value: 'select' }, { name: 'Reactions', value: 'reactions' }] },
        { type: 4, name: 'max', description: 'How many of these roles one person can have (1 = just one; empty = any)' },
        { type: 3, name: 'emojis', description: 'For reactions: one emoji per role, in order, with spaces between' },
      ],
      async run(i) {
        requirePermission(i, Permissions.MANAGE_ROLES)
        const picked = SLOTS.map((s) => i.option<string>(s)).filter((x): x is string => !!x)
        const kind = i.option<string>('style') === 'reactions' ? 'reactions' : 'select'
        const emojis = (i.option<string>('emojis') ?? '').trim().split(/\s+/).filter(Boolean)
        if (kind === 'reactions' && emojis.length !== picked.length) throw new UserError(`Give one emoji per role in **emojis** (${picked.length} role${picked.length === 1 ? '' : 's'}, ${emojis.length} emoji).`)
        const { roles: offered } = await postRoleMenu(ctx, i.guildId!, i.channelId, { title: i.option<string>('title') ?? '', description: i.option<string>('description'), roles: picked, kind, max: i.option<number>('max') ?? 0, emojis }, i.user.id)
        await i.reply(`Posted. If picking fails, drag my role above ${offered.length === 1 ? 'that role' : 'those roles'} in Server Settings → Roles.`, { ephemeral: true })
      },
    }],

    components: {
      async roles(i) {
        if (!i.guildId || !i.raw.member) throw new UserError('That only works in a server.')
        // The roles this menu manages are its own options; leave every other role alone.
        const menu = i.message?.components?.[0]?.components?.[0] as SelectMenu | undefined
        const managed = new Set(menu?.options.map((o) => o.value) ?? [])
        const chosen = (i.data.values ?? []).filter((v) => managed.has(v))
        const max = (i.message && ctx.store.roleMenuByMessage(i.message.id)?.max_picks) || menu?.max_values || managed.size
        if (chosen.length > max) throw new UserError(max === 1 ? 'Pick just one.' : `Pick up to ${max}.`)
        const current = i.raw.member.roles
        const next = [...current.filter((r) => !managed.has(r)), ...chosen]
        const added = chosen.filter((r) => !current.includes(r))
        const removed = current.filter((r) => managed.has(r) && !chosen.includes(r))
        if (!added.length && !removed.length) return i.reply('No change.', { ephemeral: true })
        await rest.patch(`/guilds/${i.guildId}/members/${i.user.id}`, { roles: next }, { reason: 'Role menu' })
        const name = (id: string) => menu?.options.find((o) => o.value === id)?.label ?? 'a role'
        const parts = [added.length ? `added ${added.map(name).join(', ')}` : '', removed.length ? `removed ${removed.map(name).join(', ')}` : ''].filter(Boolean)
        ctx.store.logActivity(i.guildId, 'roles', { actor: i.user.id, detail: parts.join('; ') })
        await i.reply(`Done: ${parts.join('; ')}.`, { ephemeral: true })
      },
    },

    events: {
      REACTION_ADD: (d) => reacted(d, true),
      REACTION_REMOVE: (d) => reacted(d, false),
    },
  }
}
