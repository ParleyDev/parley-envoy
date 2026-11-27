/**
 * "Report to mods": right-click a message → Apps → Report to mods.
 *
 * Shows: a message command; opening a form from it; saving state so buttons can stay short (custom_id is at most
 * 100 characters); buttons in the mod log that act and then update their own message; first-click-wins handling;
 * the same action from the dashboard, which edits the log entry's embed and buttons through the REST API instead.
 */
import { Colors, embed, messageLink, rankProblem, UserError, type Context, type Feature } from '../bot.ts'
import { Permissions } from '../parley/permissions.ts'
import type { Embed, Message } from '../parley/types.ts'
import { clip } from '../util.ts'

export type ReportAction = 'delete' | 'timeout' | 'dismiss'

const ACTIONS: Record<ReportAction, { outcome: string; color: number; perms: bigint[] }> = {
  delete: { outcome: 'Message deleted', color: Colors.ok, perms: [Permissions.MANAGE_MESSAGES] },
  timeout: { outcome: 'Timed out for 1 hour', color: Colors.ok, perms: [Permissions.MODERATE_MEMBERS] },
  dismiss: { outcome: 'Dismissed', color: Colors.info, perms: [Permissions.MANAGE_MESSAGES, Permissions.MODERATE_MEMBERS] },
}

const handledEmbed = (original: Embed | undefined, who: string, outcome: string, color: number): Embed =>
  ({ ...original, color, fields: [...(original?.fields ?? []), { name: 'Handled', value: `${outcome} by <@${who}>` }] })

/**
 * Act on a report: check the person may, claim it (the first moderator wins), do it, and reopen it if doing it
 * failed. `can` says whether they hold a permission. Returns what happened, for the log entry.
 */
export async function handleReport(ctx: Context, guildId: string, id: number, action: ReportAction, actor: { id: string; name: string }, can: (perm: bigint) => boolean) {
  const { rest, store } = ctx
  const spec = Object.hasOwn(ACTIONS, action) ? ACTIONS[action] : undefined
  if (!spec) throw new UserError("That isn't something I can do with a report.")
  if (!spec.perms.some(can)) throw new UserError(action === 'dismiss' ? 'Only moderators can handle reports.' : `You need the **${action === 'delete' ? 'Manage messages' : 'Moderate members'}** permission for that.`)
  const report = store.report(id)
  if (!report || report.guild_id !== guildId) throw new UserError("I can't find that report any more.")
  if (action === 'timeout') {
    const problem = await rankProblem(ctx, guildId, actor.id, report.author_id)
    if (problem) throw new UserError(problem)
  }
  if (!store.closeReport(id, actor.id, spec.outcome)) throw new UserError(`Already handled: ${store.report(id)?.outcome ?? 'done'}.`)
  try {
    if (action === 'delete') await rest.delete(`/channels/${report.channel_id}/messages/${report.message_id}`, { reason: `Report #${id}, by ${actor.name}` })
    if (action === 'timeout') await rest.put(`/guilds/${guildId}/members/${report.author_id}/timeout`, { minutes: 60 }, { reason: `Report #${id}, by ${actor.name}` })
  } catch (err) { store.reopenReport(id); throw err }
  store.logActivity(guildId, 'report-handled', { actor: actor.id, target: report.author_id, detail: `#${id} · ${spec.outcome}` })
  return { report, outcome: spec.outcome, color: spec.color }
}

/**
 * From outside an interaction (the dashboard): mark the log entry handled by editing its embed and removing its
 * buttons. A bot can edit its own messages' embeds and buttons with PATCH.
 */
export async function markLogHandled(ctx: Context, reportId: number, who: string, outcome: string, color: number) {
  const r = ctx.store.report(reportId)
  if (!r?.log_channel_id || !r.log_message_id) return
  try {
    const msg = await ctx.rest.get<Message>(`/channels/${r.log_channel_id}/messages/${r.log_message_id}`)
    await ctx.rest.patch(`/channels/${r.log_channel_id}/messages/${r.log_message_id}`, { embeds: [handledEmbed(msg.embeds?.[0] ?? undefined, who, outcome, color)], components: [] })
  } catch (err) { console.warn(`[reports] couldn't update the log entry of report ${reportId}:`, (err as Error).message) }
}

export function reports(ctx: Context): Feature {
  const { rest, store } = ctx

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
        const id = store.addReport({ guild_id: i.guildId!, channel_id: channelId, message_id: messageId, author_id: msg.author.id, reporter_id: i.user.id, reason, excerpt: clip(msg.content || '', 500) })
        const logChannel = store.settings(i.guildId!).log_channel!
        store.logActivity(i.guildId!, 'report', { actor: i.user.id, target: msg.author.id, detail: `#${id} · ${clip(reason, 120)}` })
        const posted = await rest.post<Message>(`/channels/${logChannel}/messages`, {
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
        store.setReportLog(id, logChannel, posted.id)
        await i.editReply("Thanks. The moderators have been told. Only they can see your report.")
      },
    },

    components: {
      // The log entry's buttons. Answering with an update rewrites the entry itself: who did what, no more buttons.
      async report(i) {
        if (!i.guildId) throw new UserError('Reports belong to servers.')
        const { outcome, color } = await handleReport(ctx, i.guildId, Number(i.args[1]), i.args[2] as ReportAction, { id: i.user.id, name: i.user.display_name }, (p) => i.can(p))
        return i.update({ embeds: [handledEmbed(i.message?.embeds?.[0] ?? undefined, i.user.id, outcome, color)], components: [] })
      },
    },
  }
}
