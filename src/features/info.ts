/**
 * "Quick info" (right-click a person → Apps), /serverinfo and /help.
 *
 * Shows: a user command; answering only to the person who asked; "thinking…" (defer) then filling in the answer;
 * embeds with fields.
 */
import { embed, type Command, type Context, type Feature } from '../bot.ts'
import { Permissions } from '../parley/permissions.ts'
import type { Channel, Guild, Member, Role } from '../parley/types.ts'
import { clip, day } from '../util.ts'

export function info(ctx: Context, allCommands: () => Command[]): Feature {
  const { rest } = ctx

  return {
    commands: [
      {
        type: 2,
        name: 'Quick info',
        async run(i) {
          const target = i.data.target_id!
          if (!i.guildId) return i.reply(`That's **${i.resolvedName('users', target)}**.`, { ephemeral: true })
          await i.defer({ ephemeral: true })
          const [members, roles] = await Promise.all([
            rest.get<Member[]>(`/guilds/${i.guildId}/members`),
            rest.get<Role[]>(`/guilds/${i.guildId}/roles`),
          ])
          const m = members.find((x) => x.user_id === target)
          if (!m) return i.editReply("They aren't in this server any more.")
          const theirRoles = roles.filter((r) => m.roles.includes(r.id)).sort((a, b) => b.position - a.position)
          const fields = [
            { name: 'Username', value: `@${m.username}`, inline: true },
            { name: 'Joined', value: day(m.joined_at), inline: true },
            { name: `Roles (${theirRoles.length})`, value: clip(theirRoles.map((r) => r.name).join(', ') || '_none_', 1000) },
          ]
          if (m.timeout_until && Date.parse(m.timeout_until) > Date.now()) fields.push({ name: 'Timed out until', value: new Date(m.timeout_until).toUTCString(), inline: false })
          // Moderators also see how many warnings they have.
          if (i.can(Permissions.MODERATE_MEMBERS)) {
            const warnings = await rest.get<unknown[]>(`/guilds/${i.guildId}/members/${target}/warnings`).catch(() => null)
            if (warnings) fields.push({ name: 'Warnings', value: String(warnings.length), inline: true })
          }
          await i.editReply({ embeds: [embed({ title: m.nickname || m.display_name, thumbnail: m.avatar_url ? { url: absolute(m.avatar_url) } : undefined, fields })] })
        },
      },
      {
        name: 'serverinfo',
        description: 'About this server: members, channels and roles.',
        async run(i) {
          if (!i.guildId) return i.reply('That only works in a server.', { ephemeral: true })
          await i.defer()
          const [guild, members, channels, roles] = await Promise.all([
            rest.get<Guild>(`/guilds/${i.guildId}`),
            rest.get<Member[]>(`/guilds/${i.guildId}/members`),
            rest.get<Channel[]>(`/guilds/${i.guildId}/channels`),
            rest.get<Role[]>(`/guilds/${i.guildId}/roles`),
          ])
          const count = (kinds: string[]) => channels.filter((c) => kinds.includes(c.kind)).length
          await i.editReply({ embeds: [embed({
            title: guild.name,
            thumbnail: guild.icon_url ? { url: absolute(guild.icon_url) } : undefined,
            fields: [
              { name: 'Owner', value: `<@${guild.owner_id}>`, inline: true },
              { name: 'Members', value: String(members.length), inline: true },
              { name: 'Roles', value: String(roles.length), inline: true },
              { name: 'Text channels', value: String(count(['text', 'announcement', 'forum', 'media'])), inline: true },
              { name: 'Voice channels', value: String(count(['voice', 'stage'])), inline: true },
            ],
          })] })
        },
      },
      {
        name: 'help',
        description: 'What Envoy can do.',
        async run(i) {
          const slash = allCommands().filter((c) => (c.type ?? 1) === 1)
          const apps = allCommands().filter((c) => c.type === 2 || c.type === 3)
          await i.reply({ embeds: [embed({
            title: 'Envoy',
            description: [
              ...slash.map((c) => `**/${c.name}**: ${c.description}`),
              '',
              ...apps.map((c) => `**${c.name}**: right-click ${c.type === 2 ? 'a person' : 'a message'} → Apps`),
            ].join('\n'),
            footer: { text: 'An example bot for Parley. Read the code at github.com/ParleyDev/parley-envoy' },
          })] }, { ephemeral: true })
        },
      },
    ],
  }

  /** Avatars and icons may be paths on the instance (/api/images/…); embeds need full addresses. */
  function absolute(url: string) { return url.startsWith('/') ? ctx.config.url + url : url }
}
