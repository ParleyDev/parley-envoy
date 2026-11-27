/**
 * /rolemenu: post a menu people use to give themselves roles (pronouns, games, pings…).
 *
 * Shows: role options; a bot posting a message with a select menu; a menu that allows picking none or several;
 * changing someone's roles; refusing to hand out roles with moderator powers; editing a posted menu's embed and menu
 * later (from the dashboard) with PATCH.
 */
import { Colors, embed, requirePermission, UserError, type Context, type Feature } from '../bot.ts'
import { hasAny, Permissions, RISKY } from '../parley/permissions.ts'
import type { Guild, Member, Message, MessageData, Role, SelectMenu } from '../parley/types.ts'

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

function menuMessage(title: string, description: string, roles: Role[]): MessageData {
  const menu: SelectMenu = {
    type: 3,
    custom_id: 'roles',
    placeholder: 'Pick roles',
    min_values: 0,
    max_values: roles.length,
    options: roles.map((r) => ({ label: r.name, value: r.id })),
  }
  return {
    embeds: [embed({ title, description: description || 'Pick as many as you like. Pick again to change them.', color: Colors.info })],
    components: [{ type: 1, components: [menu] }],
  }
}

export interface MenuInput { title: string; description?: string; roles: string[] }

function tidy(input: MenuInput) {
  const title = input.title.trim().slice(0, 256)
  if (!title) throw new UserError('Give the menu a title.')
  return { title, description: (input.description ?? '').trim().slice(0, 1000) }
}

/** Post a role menu and remember it. */
export async function postRoleMenu(ctx: Context, guildId: string, channelId: string, input: MenuInput, by: string) {
  const { title, description } = tidy(input)
  const roles = await checkedRoles(ctx, guildId, input.roles, by)
  const msg = await ctx.rest.post<Message>(`/channels/${channelId}/messages`, menuMessage(title, description, roles))
  const id = ctx.store.addRoleMenu({ guild_id: guildId, channel_id: channelId, message_id: msg.id, title, description, roles: roles.map((r) => r.id), created_by: by })
  ctx.store.logActivity(guildId, 'rolemenu', { actor: by, detail: title })
  return { id, roles }
}

/** Change a posted menu in place: its title, text and roles. */
export async function editRoleMenu(ctx: Context, guildId: string, id: number, input: MenuInput, by: string) {
  const menu = ctx.store.roleMenu(id)
  if (!menu || menu.guild_id !== guildId) throw new UserError("I can't find that menu.")
  const { title, description } = tidy(input)
  const roles = await checkedRoles(ctx, guildId, input.roles, by)
  await ctx.rest.patch(`/channels/${menu.channel_id}/messages/${menu.message_id}`, menuMessage(title, description, roles))
  ctx.store.updateRoleMenu(id, { title, description, roles: roles.map((r) => r.id) })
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

  return {
    commands: [{
      name: 'rolemenu',
      description: 'Post a menu members can use to pick their own roles.',
      options: [
        { type: 3, name: 'title', description: 'What the menu is for, e.g. "Pick your pronouns"', required: true },
        ...SLOTS.map((name, n) => ({ type: 8 as const, name, description: n === 0 ? 'A role to offer' : 'Another role (optional)', required: n === 0 })),
        { type: 3, name: 'description', description: 'A line under the title' },
      ],
      async run(i) {
        requirePermission(i, Permissions.MANAGE_ROLES)
        const picked = SLOTS.map((s) => i.option<string>(s)).filter((x): x is string => !!x)
        const { roles: offered } = await postRoleMenu(ctx, i.guildId!, i.channelId, { title: i.option<string>('title') ?? '', description: i.option<string>('description'), roles: picked }, i.user.id)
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
  }
}
