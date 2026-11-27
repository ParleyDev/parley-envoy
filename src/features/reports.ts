/**
 * "Report to mods": right-click a message → Apps → Report to mods.
 *
 * Shows: a message command; opening a form from it; saving state so buttons can stay short (custom_id is at most
 * 100 characters); buttons in the mod log that act and then update their own message; first-click-wins handling.
 */
import { Colors, embed, messageLink, rankProblem, requirePermission, UserError, type Context, type Feature } from '../bot.ts'
import type { Interaction } from '../parley/interaction.ts'
import { Permissions } from '../parley/permissions.ts'
import type { Embed, Message } from '../parley/types.ts'
import { clip } from '../util.ts'

export function reports(ctx: Context): Feature {
  const { rest, store } = ctx

  const handledEmbed = (original: Embed | undefined, who: string, outcome: string, color: number): Embed =>
    ({ ...original, color, fields: [...(original?.fields ?? []), { name: 'Handled', value: `${outcome} by <@${who}>` }] })

  /** First click wins: mark the report handled, or explain that someone already did. */
  function claim(i: Interaction, outcome: string) {
    const id = Number(i.args[1])
    const report = store.report(id)
    if (!report || report.guild_id !== i.guildId) throw new UserError("I can't find that report any more.")
    if (!store.closeReport(id, i.user.id, outcome)) throw new UserError(`Already handled: ${store.report(id)?.outcome ?? 'done'}.`)
    return report
  }

  /**
   * Mark the log entry handled: who did what, and no more buttons. A button's answer can rewrite the message it's on
   * (an update), as long as it comes within 3 seconds, so the action itself has to be quick.
   */
  function finish(i: Interaction, outcome: string, color: number) {
    return i.update({ embeds: [handledEmbed(i.message?.embeds?.[0] ?? undefined, i.user.id, outcome, color)], components: [] })
  }

  return {
    commands: [{
      type: 3,
      name: 'Report to mods',
      async run(i) {
        if (!i.guildId) throw new UserError('Reports are for messages in servers.')
        if (!store.settings(i.guildId).log_channel) throw new UserError("This server hasn't set up a mod log yet, so there's nowhere to send reports. A moderator can run /setup.")
        const msg = i.data.resolved?.messages?.[i.data.target_id!]
        if (!msg) throw new UserError("I couldn't see that message.")
        if (msg.author.id === i.user.id) throw new UserError("You can't report your own message.")
        await i.showModal({
          title: 'Report to mods',
          custom_id: `report-form:${msg.channel_id}:${msg.id}`,
          components: [{ type: 1, components: [{ type: 4, custom_id: 'why', label: "What's wrong with it?", style: 2, required: true, max_length: 500, placeholder: 'The mods will see this and the message.' }] }],
        })
      },
    }],

    forms: {
      async 'report-form'(i) {
        const [, channelId, messageId] = i.args
        const reason = i.field('why').trim()
        await i.defer({ ephemeral: true })
        const msg = await rest.get<Message>(`/channels/${channelId}/messages/${messageId}`)
        const id = store.addReport({ guild_id: i.guildId!, channel_id: channelId, message_id: messageId, author_id: msg.author.id, reporter_id: i.user.id, reason })
        const logChannel = store.settings(i.guildId!).log_channel!
        await rest.post(`/channels/${logChannel}/messages`, {
          embeds: [embed({
            title: `Report #${id}`,
            url: messageLink(ctx, i.guildId, channelId, messageId),
            color: Colors.danger,
            description: clip(msg.content || '_(no text)_', 1000),
            fields: [
              { name: 'Posted by', value: `<@${msg.author.id}>`, inline: true },
              { name: 'In', value: `<#${channelId}>`, inline: true },
              { name: 'Reported by', value: `<@${i.user.id}>`, inline: true },
              { name: 'Why', value: clip(reason, 1000) },
            ],
            timestamp: new Date().toISOString(),
          })],
          components: [{ type: 1, components: [
            { type: 2, style: 4, label: 'Delete message', custom_id: `report:${id}:delete` },
            { type: 2, style: 2, label: 'Time out 1 hour', custom_id: `report:${id}:timeout` },
            { type: 2, style: 3, label: 'Dismiss', custom_id: `report:${id}:dismiss` },
            { type: 2, style: 5, label: 'Open', url: messageLink(ctx, i.guildId, channelId, messageId) },
          ] }],
        })
        await i.editReply("Thanks. The moderators have been told. Only they can see your report.")
      },
    },

    components: {
      async report(i) {
        const action = i.args[2]
        if (action === 'delete') {
          requirePermission(i, Permissions.MANAGE_MESSAGES)
          const r = claim(i, 'Message deleted')
          try { await rest.delete(`/channels/${r.channel_id}/messages/${r.message_id}`, { reason: `Report #${r.id}` }) }
          catch (err) { store.reopenReport(r.id); throw err }
          return finish(i, 'Message deleted', Colors.ok)
        }
        if (action === 'timeout') {
          requirePermission(i, Permissions.MODERATE_MEMBERS)
          const pending = store.report(Number(i.args[1]))
          const problem = pending && await rankProblem(ctx, i.guildId!, i.user.id, pending.author_id)
          if (problem) throw new UserError(problem)
          const r = claim(i, 'Timed out for 1 hour')
          try { await rest.put(`/guilds/${r.guild_id}/members/${r.author_id}/timeout`, { minutes: 60 }, { reason: `Report #${r.id}, by ${i.user.display_name}` }) }
          catch (err) { store.reopenReport(r.id); throw err }
          return finish(i, 'Timed out for 1 hour', Colors.ok)
        }
        if (!i.can(Permissions.MANAGE_MESSAGES) && !i.can(Permissions.MODERATE_MEMBERS)) throw new UserError('Only moderators can handle reports.')
        claim(i, 'Dismissed')
        return finish(i, 'Dismissed', Colors.info)
      },
    },
  }
}
