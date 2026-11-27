// The parts of Parley's objects Envoy reads. Ids are UUIDs (strings). The full shapes are in the API reference:
// <your instance>/developers and /api/v1/openapi.json.

export interface User {
  id: string
  username: string
  display_name: string
  avatar_url?: string | null
  bot?: boolean
}

export interface Member {
  guild_id: string
  user_id: string
  username: string
  display_name: string
  nickname?: string | null
  avatar_url?: string | null
  joined_at: string
  roles: string[]
  timeout_until?: string | null
}

export interface Role {
  id: string
  name: string
  /** A permissions bit set, as a decimal string or a number. */
  permissions: string | number
  /** Higher sits above lower. */
  position: number
  /** Set on the role a bot gets when it's added; it can't be given to people. */
  managed_app_id?: string | null
}

export interface Guild {
  id: string
  name: string
  owner_id: string
  icon_url?: string | null
}

export interface Channel {
  id: string
  name: string
  kind: string
  guild_id?: string | null
}

export interface Message {
  id: string
  channel_id: string
  guild_id?: string | null
  content: string
  author: User
  created_at: string
  attachments?: { filename: string; url: string }[]
  embeds?: Embed[] | null
  components?: ActionRow[]
}

export interface Embed {
  title?: string
  description?: string
  url?: string
  /** 0xRRGGBB */
  color?: number
  timestamp?: string
  author?: { name: string; url?: string; icon_url?: string }
  footer?: { text: string; icon_url?: string }
  thumbnail?: { url: string }
  image?: { url: string }
  fields?: { name: string; value: string; inline?: boolean }[]
}

/** Button styles: 1 primary, 2 secondary, 3 success, 4 danger, 5 link (url, no custom_id). */
export interface Button { type: 2; style: 1 | 2 | 3 | 4 | 5; label: string; custom_id?: string; url?: string; emoji?: string; disabled?: boolean }
export interface SelectOption { label: string; value: string; description?: string; emoji?: string; default?: boolean }
export interface SelectMenu { type: 3; custom_id: string; options: SelectOption[]; placeholder?: string; min_values?: number; max_values?: number; disabled?: boolean }
/** A text input in a form: style 1 one line, 2 paragraph. */
export interface TextInput { type: 4; custom_id: string; label: string; style: 1 | 2; required?: boolean; value?: string; placeholder?: string; min_length?: number; max_length?: number }
/** A row holds up to 5 buttons, or one select menu, or (in a form) one text input. */
export interface ActionRow { type: 1; components: (Button | SelectMenu | TextInput)[] }

/** What a message is made of, when sending or answering. */
export interface MessageData {
  content?: string
  embeds?: Embed[]
  components?: ActionRow[]
  /** 64 (EPHEMERAL): only the person who used the command sees it. Interaction answers only. */
  flags?: number
}

export interface Modal { title: string; custom_id: string; components: ActionRow[] }

/** 1 slash command, 2 user command (right-click a person), 3 message command (right-click a message). */
export type CommandType = 1 | 2 | 3

/** 3 text, 4 whole number, 5 yes/no, 6 user, 7 channel, 8 role, 10 number. */
export type OptionType = 3 | 4 | 5 | 6 | 7 | 8 | 10

export interface CommandOption {
  type: OptionType
  name: string
  description: string
  required?: boolean
  choices?: { name: string; value: string | number }[]
  autocomplete?: boolean
}

export interface CommandDefinition {
  type?: CommandType
  name: string
  description?: string
  options?: CommandOption[]
}

/** 2 command, 3 button or menu (component), 4 autocomplete, 5 form submitted. */
export type InteractionType = 2 | 3 | 4 | 5

export interface InteractionOption { name: string; type: OptionType; value: string | number | boolean; focused?: boolean }

export interface InteractionPayload {
  id: string
  token: string
  application_id: string
  type: InteractionType
  guild_id: string | null
  channel_id: string
  user: User
  /** In servers: the person's roles and their permissions in this channel (a decimal string). */
  member: { nickname: string | null; roles: string[]; permissions: string } | null
  /** For components: the message the button or menu is on. */
  message: Message | null
  data: {
    // commands and autocomplete
    id?: string
    name?: string
    type?: CommandType
    options?: InteractionOption[]
    target_id?: string | null
    resolved?: {
      users?: Record<string, { id: string; name: string }>
      channels?: Record<string, { id: string; name: string }>
      roles?: Record<string, { id: string; name: string }>
      messages?: Record<string, Message>
    }
    // components and forms
    custom_id?: string
    values?: string[]
    components?: { custom_id: string; value: string }[] | ActionRow[]
  }
}
