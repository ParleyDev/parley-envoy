/**
 * /rolemenu: post a menu people use to give themselves roles (pronouns, games, pings…).
 *
 * Shows: role options; a bot posting a message with a select menu; a menu that allows picking none or several;
 * changing someone's roles; refusing to hand out roles with moderator powers.
 */
import { Colors, embed, requirePermission, UserError, type Context, type Feature } from '../bot.ts'
import { hasAny, Permissions, RISKY } from '../parley/permissions.ts'
import type { Role, SelectMenu } from '../parley/types.ts'

const SLOTS = ['role1', 'role2', 'role3', 'role4', 'role5', 'role6', 'role7', 'role8']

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
        const all = await rest.get<Role[]>(`/guilds/${i.guildId}/roles`)
        const picked = [...new Set(SLOTS.map((s) => i.option<string>(s)).filter((x): x is string => !!x))]
        const offered: Role[] = []
        for (const id of picked) {
          const role = all.find((r) => r.id === id)
          if (!role) throw new UserError("One of those roles doesn't exist any more.")
          if (role.id === i.guildId || role.name === '@everyone') throw new UserError('Everyone has @everyone already.')
          if (role.managed_app_id) throw new UserError(`**${role.name}** belongs to an app and can't be given to people.`)
          // A self-serve menu must never hand out moderator powers.
          if (hasAny(role.permissions, RISKY)) throw new UserError(`**${role.name}** has moderator or admin powers, so I won't put it in a menu anyone can use.`)
          offered.push(role)
        }
        const menu: SelectMenu = {
          type: 3,
          custom_id: 'roles',
          placeholder: 'Pick roles',
          min_values: 0,
          max_values: offered.length,
          options: offered.map((r) => ({ label: r.name, value: r.id })),
        }
        await rest.post(`/channels/${i.channelId}/messages`, {
          embeds: [embed({ title: i.option<string>('title'), description: i.option<string>('description') || 'Pick as many as you like. Pick again to change them.', color: Colors.info })],
          components: [{ type: 1, components: [menu] }],
        })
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
        await i.reply(`Done: ${parts.join('; ')}.`, { ephemeral: true })
      },
    },
  }
}
