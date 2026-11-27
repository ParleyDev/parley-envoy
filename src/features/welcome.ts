/**
 * /setup (the mod log and welcome channels) and the welcome message for new members.
 *
 * Shows: channel options; a settings card with buttons; a form pre-filled with the current text; reacting to a gateway
 * event (GUILD_MEMBER_ADD, which needs the privileged Server Members intent).
 */
import { embed, requirePermission, UserError, type Context, type Feature } from '../bot.ts'
import type { Interaction } from '../parley/interaction.ts'
import { Permissions } from '../parley/permissions.ts'
import type { Guild, Member, MessageData } from '../parley/types.ts'
import { fillTemplate } from '../util.ts'

export const DEFAULT_WELCOME = 'Welcome to **{server}**, {user}! 👋'

/** Post the server's welcome for someone, if welcomes are on. Returns whether it posted. */
export async function sendWelcome(ctx: Context, guildId: string, userId: string, displayName: string): Promise<boolean> {
  const s = ctx.store.settings(guildId)
  if (!s.welcome_channel) return false
  const guild = await ctx.rest.get<Guild>(`/guilds/${guildId}`)
  const content = fillTemplate(s.welcome_message ?? DEFAULT_WELCOME, { user: `<@${userId}>`, name: displayName, server: guild.name })
  await ctx.rest.post(`/channels/${s.welcome_channel}/messages`, { content })
  return true
}

export function welcome(ctx: Context): Feature {
  const { store } = ctx

  function card(guildId: string): MessageData {
    const s = store.settings(guildId)
    return {
      embeds: [embed({
        title: 'Envoy settings',
        fields: [
          { name: 'Mod log', value: s.log_channel ? `<#${s.log_channel}>` : '_off_: reports and moderation actions are not logged', inline: false },
          { name: 'Welcome channel', value: s.welcome_channel ? `<#${s.welcome_channel}>` : '_off_', inline: false },
          { name: 'Welcome message', value: s.welcome_message ?? DEFAULT_WELCOME, inline: false },
        ],
        footer: { text: 'Change channels with /setup logs: welcome:. {user}, {name} and {server} fill themselves in.' },
      })],
      components: [{ type: 1, components: [
        { type: 2, style: 1, label: 'Edit welcome message', custom_id: 'setup:message' },
        { type: 2, style: 2, label: 'Test it', custom_id: 'setup:test', disabled: !s.welcome_channel },
        { type: 2, style: 4, label: 'Turn welcomes off', custom_id: 'setup:welcome-off', disabled: !s.welcome_channel },
        { type: 2, style: 4, label: 'Turn the log off', custom_id: 'setup:log-off', disabled: !s.log_channel },
      ] }],
    }
  }

  const post = (guildId: string, userId: string, displayName: string) => sendWelcome(ctx, guildId, userId, displayName)
  const changed = (i: Interaction, what: string) => store.logActivity(i.guildId!, 'settings', { actor: i.user.id, detail: what })

  const manage = (i: Interaction) => requirePermission(i, Permissions.MANAGE_GUILD)

  return {
    commands: [{
      name: 'setup',
      description: 'Choose where Envoy logs moderation and welcomes new members.',
      options: [
        { type: 7, name: 'logs', description: 'Channel for reports and moderation actions (moderators only, ideally)' },
        { type: 7, name: 'welcome', description: 'Channel to greet new members in' },
      ],
      async run(i) {
        manage(i)
        const logs = i.option<string>('logs'), hello = i.option<string>('welcome')
        if (logs || hello) {
          store.updateSettings(i.guildId!, { ...(logs ? { log_channel: logs } : {}), ...(hello ? { welcome_channel: hello } : {}) })
          changed(i, [logs && 'mod log', hello && 'welcome channel'].filter(Boolean).join(' and '))
        }
        await i.reply(card(i.guildId!), { ephemeral: true })
      },
    }],

    components: {
      async setup(i) {
        manage(i)
        const gid = i.guildId!
        switch (i.args[1]) {
          case 'message':
            return i.showModal({
              title: 'Welcome message',
              custom_id: 'setup-message',
              components: [{ type: 1, components: [{ type: 4, custom_id: 'text', label: 'Message', style: 2, max_length: 1000, value: store.settings(gid).welcome_message ?? DEFAULT_WELCOME, placeholder: DEFAULT_WELCOME }] }],
            })
          case 'test':
            await post(gid, i.user.id, i.user.display_name)
            return i.update(card(gid))
          case 'welcome-off':
            store.updateSettings(gid, { welcome_channel: null })
            changed(i, 'welcomes off')
            return i.update(card(gid))
          case 'log-off':
            store.updateSettings(gid, { log_channel: null })
            changed(i, 'mod log off')
            return i.update(card(gid))
        }
        throw new UserError('That button is out of date. Run /setup again.')
      },
    },

    forms: {
      async 'setup-message'(i) {
        manage(i)
        const text = i.field('text').trim()
        store.updateSettings(i.guildId!, { welcome_message: text && text !== DEFAULT_WELCOME ? text : null })
        changed(i, 'welcome message')
        await i.reply({ ...card(i.guildId!), content: 'Saved.' }, { ephemeral: true })
      },
    },

    events: {
      async GUILD_MEMBER_ADD(m: Member) {
        if (m.user_id === ctx.me.id) return
        store.logActivity(m.guild_id, 'join', { target: m.user_id })
        try { if (await post(m.guild_id, m.user_id, m.nickname || m.display_name)) store.logActivity(m.guild_id, 'welcome', { target: m.user_id }) }
        catch (err) { console.warn(`[welcome] couldn't greet in ${m.guild_id}:`, (err as Error).message) }
      },
      async GUILD_MEMBER_REMOVE(d: { guild_id: string; user_id?: string; user?: { id: string } }) {
        const id = d.user_id ?? d.user?.id
        if (id && id !== ctx.me.id) store.logActivity(d.guild_id, 'leave', { target: id })
      },
    },
  }
}
