/**
 * Saved replies: /tag posts one, /tag-edit writes one (in a form), /tag-delete removes one.
 *
 * Shows: autocomplete from the bot's own data; a form opened straight from a command, pre-filled for edits.
 */
import { requirePermission, UserError, type Context, type Feature } from '../bot.ts'
import type { Interaction } from '../parley/interaction.ts'
import { Permissions } from '../parley/permissions.ts'
import { tagName } from '../util.ts'

export function tags(ctx: Context): Feature {
  const { store } = ctx

  /** Suggest tag names matching what's typed so far. */
  async function suggest(i: Interaction) {
    if (!i.guildId) return i.suggest([])
    const typed = String(i.focused()?.value ?? '')
    await i.suggest(store.findTags(i.guildId, typed).map((name) => ({ name, value: name })))
  }

  const nameOption = (description: string) => ({ type: 3 as const, name: 'name', description, required: true, autocomplete: true })

  return {
    commands: [
      {
        name: 'tag',
        description: 'Post a saved reply.',
        options: [nameOption('Which one'), { type: 6, name: 'for', description: 'Mention someone with it' }],
        autocomplete: suggest,
        async run(i) {
          if (!i.guildId) throw new UserError('Tags belong to servers.')
          const name = tagName(i.option<string>('name') ?? '')
          const tag = name ? store.tag(i.guildId, name) : undefined
          if (!tag) throw new UserError(`There's no tag called "${i.option<string>('name')}". Moderators can add it with /tag-edit.`)
          store.useTag(i.guildId, tag.name)
          store.logActivity(i.guildId, 'tag', { actor: i.user.id, detail: tag.name })
          const who = i.option<string>('for')
          await i.reply(who ? `<@${who}> ${tag.content}` : tag.content)
        },
      },
      {
        name: 'tag-edit',
        description: 'Write a new saved reply, or change one.',
        options: [nameOption('Its name: letters, digits, - and _')],
        autocomplete: suggest,
        async run(i) {
          requirePermission(i, Permissions.MANAGE_MESSAGES)
          const name = tagName(i.option<string>('name') ?? '')
          if (!name) throw new UserError('Tag names are up to 32 letters, digits, - or _.')
          const existing = store.tag(i.guildId!, name)
          await i.showModal({
            title: existing ? `Edit "${name}"` : `New tag "${name}"`,
            custom_id: `tag-form:${name}`,
            components: [{ type: 1, components: [{ type: 4, custom_id: 'content', label: 'What it says', style: 2, max_length: 2000, value: existing?.content }] }],
          })
        },
      },
      {
        name: 'tag-delete',
        description: 'Delete a saved reply.',
        options: [nameOption('Which one')],
        autocomplete: suggest,
        async run(i) {
          requirePermission(i, Permissions.MANAGE_MESSAGES)
          const name = tagName(i.option<string>('name') ?? '') ?? ''
          if (!store.deleteTag(i.guildId!, name)) throw new UserError(`There's no tag called "${name}".`)
          await i.reply(`Deleted **${name}**.`, { ephemeral: true })
        },
      },
    ],

    forms: {
      async 'tag-form'(i) {
        requirePermission(i, Permissions.MANAGE_MESSAGES)
        const name = i.args[1]
        const content = i.field('content').trim()
        if (!content) throw new UserError('A tag needs some text.')
        store.saveTag(i.guildId!, name, content, i.user.id)
        await i.reply(`Saved **${name}**. Post it with \`/tag name:${name}\`.`, { ephemeral: true })
      },
    },
  }
}
