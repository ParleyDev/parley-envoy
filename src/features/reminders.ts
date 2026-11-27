/**
 * /remind: "remind me in 2h to stretch".
 *
 * Shows: work that happens later, on a timer, surviving restarts (it's saved); a Cancel button only the person who
 * set it can use; falling back to a DM when the bot can't post where the reminder was set.
 */
import { UserError, type Context, type Feature } from '../bot.ts'
import { clip, formatDuration, parseDuration } from '../util.ts'

const MAX = 30 * 86_400_000
const PER_PERSON = 25

export function reminders(ctx: Context): Feature {
  const { rest, store } = ctx
  let running = false

  async function deliver() {
    if (running) return
    running = true
    try {
      for (const r of store.dueReminders()) {
        const content = `⏰ <@${r.user_id}>, you asked me to remind you: ${r.text}`
        try {
          await rest.post(`/channels/${r.channel_id}/messages`, { content })
        } catch {
          // Can't post there (a DM with someone else, or the channel's gone): try a DM instead.
          try {
            const dm = await rest.post<{ id: string }>('/users/@me/channels', { recipient_id: r.user_id })
            await rest.post(`/channels/${dm.id}/messages`, { content })
          } catch (err) { console.warn(`[remind] couldn't deliver reminder ${r.id}:`, (err as Error).message) }
        }
        store.deleteReminder(r.id)
        if (r.guild_id) store.logActivity(r.guild_id, 'reminded', { target: r.user_id })
      }
    } finally { running = false }
  }

  return {
    commands: [{
      name: 'remind',
      description: 'Remind you about something later.',
      options: [
        { type: 3, name: 'in', description: 'When: 10m, 2h, 1d 6h, 1 week…', required: true },
        { type: 3, name: 'about', description: 'What to remind you about', required: true },
      ],
      async run(i) {
        const ms = parseDuration(i.option<string>('in') ?? '')
        if (ms === null) throw new UserError('Say when like 10m, 2h, 1d 6h or 1 week.')
        if (ms < 60_000 || ms > MAX) throw new UserError('Pick a time between 1 minute and 30 days.')
        if (store.pendingReminders(i.user.id) >= PER_PERSON) throw new UserError(`You have ${PER_PERSON} reminders waiting already.`)
        const text = clip((i.option<string>('about') ?? '').trim(), 500)
        const id = store.addReminder(i.user.id, i.channelId, text, Date.now() + ms, i.guildId)
        if (i.guildId) store.logActivity(i.guildId, 'remind', { actor: i.user.id, detail: formatDuration(ms) })
        await i.reply({
          content: `Okay, in ${formatDuration(ms)} I'll remind you: ${text}`,
          components: [{ type: 1, components: [{ type: 2, style: 2, label: 'Cancel', custom_id: `remind-cancel:${id}` }] }],
        }, { ephemeral: true })
      },
    }],

    components: {
      async 'remind-cancel'(i) {
        const ok = store.deleteReminder(Number(i.args[1]), i.user.id)
        await i.update({ content: ok ? 'Cancelled.' : "That reminder has already gone off, or isn't yours.", components: [] })
      },
    },

    start() {
      void deliver()
      setInterval(() => void deliver(), 15_000).unref()
    },
  }
}
