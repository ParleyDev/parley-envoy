/** Permission bits (the same as Discord's). Permission sets travel as decimal strings: read them with BigInt. */
export const Permissions = {
  KICK_MEMBERS: 1n << 1n,
  BAN_MEMBERS: 1n << 2n,
  ADMINISTRATOR: 1n << 3n,
  MANAGE_CHANNELS: 1n << 4n,
  MANAGE_GUILD: 1n << 5n,
  ADD_REACTIONS: 1n << 6n,
  VIEW_AUDIT_LOG: 1n << 7n,
  VIEW_CHANNEL: 1n << 10n,
  SEND_MESSAGES: 1n << 11n,
  MANAGE_MESSAGES: 1n << 13n,
  EMBED_LINKS: 1n << 14n,
  READ_MESSAGE_HISTORY: 1n << 16n,
  MENTION_EVERYONE: 1n << 17n,
  MANAGE_NICKNAMES: 1n << 27n,
  MANAGE_ROLES: 1n << 28n,
  MODERATE_MEMBERS: 1n << 29n,
} as const

export type Permission = keyof typeof Permissions

/** Whether a permission set has `perm` (Administrator has everything). */
export function has(set: string | number | bigint | null | undefined, perm: bigint): boolean {
  if (set === null || set === undefined) return false
  const bits = BigInt(set)
  return (bits & Permissions.ADMINISTRATOR) !== 0n || (bits & perm) === perm
}

/** Whether a permission set has any of the bits in `perms`. */
export function hasAny(set: string | number | bigint | null | undefined, perms: bigint): boolean {
  if (set === null || set === undefined) return false
  return (BigInt(set) & perms) !== 0n
}

/** Powers that should never be handed out by a self-serve role menu. */
export const RISKY = Permissions.ADMINISTRATOR | Permissions.MANAGE_GUILD | Permissions.MANAGE_ROLES | Permissions.MANAGE_CHANNELS
  | Permissions.KICK_MEMBERS | Permissions.BAN_MEMBERS | Permissions.MODERATE_MEMBERS | Permissions.MANAGE_MESSAGES
  | Permissions.MANAGE_NICKNAMES | Permissions.VIEW_AUDIT_LOG | Permissions.MENTION_EVERYONE

/** Plain names for error messages. */
export function permissionName(perm: bigint): string {
  const name = Object.entries(Permissions).find(([, v]) => v === perm)?.[0] ?? 'that permission'
  return name.toLowerCase().split('_').map((w, i) => (i === 0 ? w[0].toUpperCase() + w.slice(1) : w)).join(' ')
}
