/**
 * One use of a command, button, menu or form, with the ways to answer it.
 *
 * Answer within 3 seconds or the person sees "didn't respond". For anything slower, `defer()` first (they see
 * "thinking…") and `editReply()` when ready; `followUp()` adds more messages for 15 minutes.
 */
import type { Rest } from './rest.ts'
import type { ActionRow, InteractionOption, InteractionPayload, MessageData, Modal } from './types.ts'
import { has } from './permissions.ts'

export const EPHEMERAL = 1 << 6

/** Interaction callback types. */
const Reply = { MESSAGE: 4, DEFER: 5, ACK: 6, UPDATE: 7, AUTOCOMPLETE: 8, FORM: 9 } as const

export class Interaction {
  readonly raw: InteractionPayload
  private readonly rest: Rest
  /** new: not answered yet; deferred: "thinking…" is showing; replied: answered. */
  state: 'new' | 'deferred' | 'replied' = 'new'

  constructor(raw: InteractionPayload, rest: Rest) {
    this.raw = raw
    this.rest = rest
  }

  get user() { return this.raw.user }
  get guildId() { return this.raw.guild_id }
  get channelId() { return this.raw.channel_id }
  get data() { return this.raw.data }
  get message() { return this.raw.message }
  /** For buttons, menus and forms: the custom_id, split on ':' (e.g. `report:42:delete` → ['report', '42', 'delete']). */
  get args(): string[] { return (this.raw.data.custom_id ?? '').split(':') }

  /** Whether the person using it has `perm` here (always false in DMs). */
  can(perm: bigint): boolean { return has(this.raw.member?.permissions, perm) }

  option<T extends string | number | boolean>(name: string): T | undefined {
    return this.raw.data.options?.find((o) => o.name === name)?.value as T | undefined
  }

  /** The option being typed into, for autocomplete. */
  focused(): InteractionOption | undefined { return this.raw.data.options?.find((o) => o.focused) }

  /** The display name Parley resolved for a user, channel or role option. */
  resolvedName(kind: 'users' | 'channels' | 'roles', id: string): string {
    return this.raw.data.resolved?.[kind]?.[id]?.name ?? id
  }

  /** A form's answer by its text input's custom_id. */
  field(customId: string): string {
    for (const c of this.raw.data.components ?? []) {
      if ('value' in c && c.custom_id === customId) return c.value
      if ('components' in c) for (const inner of (c as ActionRow).components) if (inner.custom_id === customId && 'value' in inner) return inner.value ?? ''
    }
    return ''
  }

  private callback(type: number, data?: unknown) {
    this.state = type === Reply.DEFER ? 'deferred' : 'replied'
    return this.rest.post(`/interactions/${this.raw.id}/${this.raw.token}/callback`, data === undefined ? { type } : { type, data }, { auth: false })
  }

  /** Answer with a message. `ephemeral`: only they see it. */
  reply(msg: MessageData | string, opts: { ephemeral?: boolean } = {}) {
    const data: MessageData = typeof msg === 'string' ? { content: msg } : { ...msg }
    if (opts.ephemeral) data.flags = (data.flags ?? 0) | EPHEMERAL
    return this.callback(Reply.MESSAGE, data)
  }

  /** Show "thinking…" and answer later with editReply(). */
  defer(opts: { ephemeral?: boolean } = {}) {
    return this.callback(Reply.DEFER, opts.ephemeral ? { flags: EPHEMERAL } : undefined)
  }

  /**
   * Buttons and menus: change the message they're on instead of sending a new one. Parley can't update a private
   * (ephemeral) answer this way, so a button on one gets a new private answer instead.
   */
  update(msg: MessageData) {
    if (!this.raw.message) return this.reply(msg, { ephemeral: true })
    return this.callback(Reply.UPDATE, msg)
  }

  /** Buttons and menus: acknowledge without changing anything. */
  acknowledge() { return this.callback(Reply.ACK) }

  /** Open a form (up to 5 text inputs). Not from another form. */
  showModal(modal: Modal) { return this.callback(Reply.FORM, modal) }

  /** Autocomplete: up to 25 suggestions. */
  suggest(choices: { name: string; value: string | number }[]) {
    return this.callback(Reply.AUTOCOMPLETE, { choices: choices.slice(0, 25) })
  }

  /** Fill in (or change) the first answer. */
  editReply(msg: MessageData | string) {
    this.state = 'replied'
    return this.rest.patch(`/interactions/${this.raw.id}/${this.raw.token}/messages/@original`, typeof msg === 'string' ? { content: msg } : msg, { auth: false })
  }

  /** Answer however fits: a reply if not answered yet, else fill in "thinking…", else a follow-up. */
  respond(msg: MessageData | string, opts: { ephemeral?: boolean } = {}) {
    if (this.state === 'new') return this.reply(msg, opts)
    if (this.state === 'deferred') return this.editReply(msg)
    return this.followUp(msg, opts)
  }

  /** Another message, for up to 15 minutes after the first answer. */
  followUp(msg: MessageData | string, opts: { ephemeral?: boolean } = {}) {
    const data: MessageData = typeof msg === 'string' ? { content: msg } : { ...msg }
    if (opts.ephemeral) data.flags = (data.flags ?? 0) | EPHEMERAL
    return this.rest.post(`/interactions/${this.raw.id}/${this.raw.token}/followup`, data, { auth: false })
  }
}
