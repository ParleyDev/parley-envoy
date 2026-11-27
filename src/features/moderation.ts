/**
 * /warn, /warnings, /timeout, /kick and /ban.
 *
 * Shows: commands with user, text, choice and yes/no options; checking the person's permissions and rank before
 * acting; reasons in the server's audit log; Parley's own warnings; a button on a private answer; the mod log.
 */
import { Colors, embed, modLog, rankProblem, requirePermission, UserError, type Context, type Feature } from '../bot.ts'
import type { Interaction } from '../parley/interaction.ts'
import { Permissions } from '../parley/permissions.ts'
import type { Guild } from '../parley/types.ts'
import { clip, day, formatDuration } from '../util.ts'

interface Warning { id: string; reason: string; created_at: string; moderator_id: string | null; moderator_name: string | null }

const DURATIONS = [
  { name: '5 minutes', value: 5 }, { name: '10 minutes', value: 10 }, { name: '1 hour', value: 60 },
  { name: '1 day', value: 1440 }, { name: '1 week', value: 10080 }, { name: 'Lift the timeout', value: 0 },
]

export function moderation(ctx: Context): Feature {
  const { rest } = ctx

  /** The checks every action shares, then the target's name. */
  async function prepare(i: Interaction, perm: bigint) {
    requirePermission(i, perm)
    // Checking ranks takes a few calls: show "thinking…" so we don't miss the 3-second deadline.
    await i.defer({ ephemeral: true })
    const target = i.option<string>('user')!
    const problem = await rankProblem(ctx, i.guildId!, i.user.id, target)
    if (problem) throw new UserError(problem)
    return { target, name: i.resolvedName('users', target), reason: (i.option<string>('reason') ?? '').trim() }
  }

  /** "by Sam: reason", so the audit log and the person's warnings say who used the bot. */
  const why = (i: Interaction, reason: string) => clip(`${i.user.display_name}: ${reason || 'no reason given'}`, 500)

  /** Into the mod log channel, and the activity log the dashboard shows (`kind`, and `extra` before the reason). */
  async function logAction(i: Interaction, kind: string, title: string, target: string, name: string, reason: string, color: number, extra = '') {
    ctx.store.logActivity(i.guildId!, kind, { actor: i.user.id, target, detail: [extra, reason].filter(Boolean).join(' · ') })
    await modLog(ctx, i.guildId!, { embeds: [embed({
      title, color,
      fields: [
        { name: 'Member', value: `<@${target}> (${name})`, inline: true },
        { name: 'Moderator', value: `<@${i.user.id}>`, inline: true },
        { name: 'Reason', value: reason || '_none given_' },
      ],
      timestamp: new Date().toISOString(),
    })] })
  }

  return {
    commands: [
      {
        name: 'warn',
        description: 'Warn a member. They get a notice, and it goes on their record.',
        options: [
          { type: 6, name: 'user', description: 'Who to warn', required: true },
          { type: 3, name: 'reason', description: 'What they did', required: true },
        ],
        async run(i) {
          const { target, name, reason } = await prepare(i, Permissions.MODERATE_MEMBERS)
          await rest.post(`/guilds/${i.guildId}/members/${target}/warnings`, { reason: why(i, reason) })
          const count = (await rest.get<Warning[]>(`/guilds/${i.guildId}/members/${target}/warnings`)).length
          await logAction(i, 'warn', `Warning #${count}`, target, name, reason, Colors.warn, `#${count}`)
          await i.editReply(`Warned **${name}**. That's warning ${count} on their record.`)
        },
      },
      {
        name: 'warnings',
        description: "See a member's warnings.",
        options: [{ type: 6, name: 'user', description: 'Whose warnings', required: true }],
        async run(i) {
          requirePermission(i, Permissions.MODERATE_MEMBERS)
          const target = i.option<string>('user')!
          const name = i.resolvedName('users', target)
          const list = await rest.get<Warning[]>(`/guilds/${i.guildId}/members/${target}/warnings`)
          if (!list.length) return i.reply(`**${name}** has no warnings.`, { ephemeral: true })
          await i.reply({
            embeds: [embed({
              title: `${name}: ${list.length} warning${list.length === 1 ? '' : 's'}`,
              color: Colors.warn,
              description: list.slice(0, 10).map((w) => `**${day(w.created_at)}**: ${clip(w.reason, 200)}`).join('\n'),
              footer: list.length > 10 ? { text: `and ${list.length - 10} older` } : undefined,
            })],
            components: [{ type: 1, components: [{ type: 2, style: 4, label: 'Clear all', custom_id: `warnings-clear:${target}` }] }],
          }, { ephemeral: true })
        },
      },
      {
        name: 'timeout',
        description: "Stop a member talking for a while, or lift their timeout.",
        options: [
          { type: 6, name: 'user', description: 'Who', required: true },
          { type: 4, name: 'duration', description: 'For how long', required: true, choices: DURATIONS },
          { type: 3, name: 'reason', description: 'Why' },
        ],
        async run(i) {
          const { target, name, reason } = await prepare(i, Permissions.MODERATE_MEMBERS)
          const minutes = i.option<number>('duration')!
          if (minutes === 0) {
            await rest.delete(`/guilds/${i.guildId}/members/${target}/timeout`, { reason: why(i, reason) })
            await logAction(i, 'untimeout', 'Timeout lifted', target, name, reason, Colors.ok)
            return i.editReply(`**${name}** can talk again.`)
          }
          await rest.put(`/guilds/${i.guildId}/members/${target}/timeout`, { minutes }, { reason: why(i, reason) })
          const length = formatDuration(minutes * 60_000)
          await logAction(i, 'timeout', `Timed out for ${length}`, target, name, reason, Colors.warn, length)
          await i.editReply(`Timed out **${name}** for ${length}.`)
        },
      },
      {
        name: 'kick',
        description: 'Remove a member from the server. They can come back with an invite.',
        options: [
          { type: 6, name: 'user', description: 'Who', required: true },
          { type: 3, name: 'reason', description: 'Why' },
        ],
        async run(i) {
          const { target, name, reason } = await prepare(i, Permissions.KICK_MEMBERS)
          await tell(target, i.guildId!, `You were removed from **{server}**.${reason ? ` Reason: ${reason}` : ''}`)
          await rest.delete(`/guilds/${i.guildId}/members/${target}`, { reason: why(i, reason) })
          await logAction(i, 'kick', 'Kicked', target, name, reason, Colors.danger)
          await i.editReply(`Kicked **${name}**.`)
        },
      },
      {
        name: 'ban',
        description: "Ban someone from the server. They can't come back until unbanned.",
        options: [
          { type: 6, name: 'user', description: 'Who', required: true },
          { type: 3, name: 'reason', description: 'Why' },
          { type: 5, name: 'delete_messages', description: 'Also delete what they posted in the last day' },
        ],
        async run(i) {
          const { target, name, reason } = await prepare(i, Permissions.BAN_MEMBERS)
          await tell(target, i.guildId!, `You were banned from **{server}**.${reason ? ` Reason: ${reason}` : ''}`)
          await rest.put(`/guilds/${i.guildId}/bans/${target}`, {
            reason: why(i, reason),
            delete_message_seconds: i.option<boolean>('delete_messages') ? 86_400 : 0,
          }, { reason: why(i, reason) })
          await logAction(i, 'ban', 'Banned', target, name, reason, Colors.danger)
          await i.editReply(`Banned **${name}**.`)
        },
      },
    ],

    components: {
      // The "Clear all" button under /warnings.
      async 'warnings-clear'(i) {
        requirePermission(i, Permissions.MODERATE_MEMBERS)
        const target = i.args[1]
        const problem = await rankProblem(ctx, i.guildId!, i.user.id, target)
        if (problem) throw new UserError(problem)
        const list = await rest.get<Warning[]>(`/guilds/${i.guildId}/members/${target}/warnings`)
        for (const w of list) await rest.delete(`/guilds/${i.guildId}/members/${target}/warnings/${w.id}`)
        ctx.store.logActivity(i.guildId!, 'warnings-cleared', { actor: i.user.id, target, detail: `${list.length}` })
        await modLog(ctx, i.guildId!, { embeds: [embed({ title: 'Warnings cleared', color: Colors.ok, description: `<@${i.user.id}> cleared ${list.length} warning(s) of <@${target}>.` })] })
        await i.update({ content: `Cleared ${list.length} warning${list.length === 1 ? '' : 's'}.`, embeds: [], components: [] })
      },
    },
  }

  /** Let someone know by DM before they lose access. They may not accept DMs; that's fine. */
  async function tell(userId: string, guildId: string, text: string) {
    try {
      const guild = await rest.get<Guild>(`/guilds/${guildId}`)
      const dm = await rest.post<{ id: string }>('/users/@me/channels', { recipient_id: userId })
      await rest.post(`/channels/${dm.id}/messages`, { content: text.replace('{server}', guild.name) })
    } catch { /* DMs closed */ }
  }
}
