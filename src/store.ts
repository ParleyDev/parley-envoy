/**
 * Envoy's own data, in SQLite (Node's built-in `node:sqlite`): per-server settings, saved replies (tags), reminders and
 * reports, role menus, an activity log for the dashboard, and dashboard sign-ins. Warnings live in Parley itself, so
 * moderators see them in Parley's own tools too.
 *
 * `events` emits 'activity' with each new Activity, so the dashboard can show it live.
 */
import { EventEmitter } from 'node:events'
import { DatabaseSync } from 'node:sqlite'

const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (
  guild_id TEXT PRIMARY KEY,
  log_channel TEXT,
  welcome_channel TEXT,
  welcome_message TEXT
);
CREATE TABLE IF NOT EXISTS tags (
  guild_id TEXT NOT NULL,
  name TEXT NOT NULL,
  content TEXT NOT NULL,
  author_id TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  uses INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, name)
);
CREATE TABLE IF NOT EXISTS reminders (
  id INTEGER PRIMARY KEY,
  user_id TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  text TEXT NOT NULL,
  due_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS reminders_due ON reminders (due_at);
CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY,
  guild_id TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  message_id TEXT NOT NULL,
  author_id TEXT NOT NULL,
  reporter_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  handled_by TEXT,
  outcome TEXT
);
CREATE TABLE IF NOT EXISTS activity (
  id INTEGER PRIMARY KEY,
  guild_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  actor_id TEXT,
  target_id TEXT,
  detail TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS activity_guild ON activity (guild_id, created_at);
CREATE TABLE IF NOT EXISTS role_menus (
  id INTEGER PRIMARY KEY,
  guild_id TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  message_id TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  roles TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  user TEXT NOT NULL,
  token TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
`

/** Columns added after the first release: added in place when an older database opens. */
const COLUMNS: [table: string, column: string, type: string][] = [
  ['reminders', 'guild_id', 'TEXT'],
  ['reminders', 'created_at', 'INTEGER'],
  ['reports', 'log_channel_id', 'TEXT'],
  ['reports', 'log_message_id', 'TEXT'],
  ['reports', 'handled_at', 'INTEGER'],
  ['reports', 'excerpt', 'TEXT'],
  ['role_menus', 'kind', "TEXT NOT NULL DEFAULT 'select'"],
  ['role_menus', 'max_picks', 'INTEGER NOT NULL DEFAULT 0'],
  ['role_menus', 'emojis', "TEXT NOT NULL DEFAULT '[]'"],
]

/**
 * What Envoy did or saw, for the dashboard: warn, timeout, untimeout, kick, ban, warnings-cleared, report,
 * report-handled, join, leave, welcome, tag, remind, reminded, roles, settings.
 */
export interface Activity { id: number; guild_id: string; kind: string; actor_id: string | null; target_id: string | null; detail: string; created_at: number }
/**
 * A posted role menu. `kind` 'select' is a select menu; 'reactions' is a message people react to, with `emojis[i]` for
 * `roles[i]`. `max_picks` is how many of its roles one person may have at once: 0 for any number, 1 for just one.
 */
export interface RoleMenu {
  id: number; guild_id: string; channel_id: string; message_id: string; title: string; description: string; roles: string[]
  kind: 'select' | 'reactions'; max_picks: number; emojis: string[]; created_by: string; created_at: number
}
export interface Session { user_id: string; user: { id: string; username: string; display_name: string; avatar_url?: string | null }; token: string; expires_at: number }

export interface Settings { log_channel: string | null; welcome_channel: string | null; welcome_message: string | null }
export interface Tag { name: string; content: string; author_id: string; updated_at: number; uses: number }
export interface Reminder { id: number; user_id: string; channel_id: string; guild_id: string | null; text: string; due_at: number; created_at: number | null }
export interface Report {
  id: number; guild_id: string; channel_id: string; message_id: string; author_id: string; reporter_id: string; reason: string; created_at: number
  handled_by: string | null; outcome: string | null; handled_at: number | null; log_channel_id: string | null; log_message_id: string | null
  /** The start of the reported message, kept in case it's deleted. */
  excerpt: string | null
}

/** Rows come back as null-prototype objects; copy them into plain ones. */
const plain = <T>(row: unknown): T => ({ ...(row as object) }) as T

export class Store {
  private readonly db: DatabaseSync
  readonly events = new EventEmitter()

  constructor(path: string) {
    this.db = new DatabaseSync(path)
    this.db.exec('PRAGMA journal_mode = WAL')
    this.db.exec(SCHEMA)
    for (const [table, column, type] of COLUMNS) {
      const has = this.db.prepare(`SELECT 1 FROM pragma_table_info('${table}') WHERE name = ?`).get(column)
      if (!has) this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`)
    }
    this.events.setMaxListeners(0)
  }

  close() { this.db.close() }

  // --- settings
  settings(guildId: string): Settings {
    const row = this.db.prepare('SELECT log_channel, welcome_channel, welcome_message FROM settings WHERE guild_id = ?').get(guildId)
    // Rows come back as null-prototype objects; copy into a plain one.
    return row ? plain<Settings>(row) : { log_channel: null, welcome_channel: null, welcome_message: null }
  }

  updateSettings(guildId: string, patch: Partial<Settings>) {
    const next = { ...this.settings(guildId), ...patch }
    this.db.prepare(`INSERT INTO settings (guild_id, log_channel, welcome_channel, welcome_message) VALUES (?, ?, ?, ?)
      ON CONFLICT (guild_id) DO UPDATE SET log_channel = excluded.log_channel, welcome_channel = excluded.welcome_channel, welcome_message = excluded.welcome_message`)
      .run(guildId, next.log_channel, next.welcome_channel, next.welcome_message)
    return next
  }

  // --- tags
  tag(guildId: string, name: string): Tag | undefined {
    return this.db.prepare('SELECT name, content, author_id, updated_at, uses FROM tags WHERE guild_id = ? AND name = ?').get(guildId, name) as unknown as Tag | undefined
  }

  /** Names containing `query`, the ones starting with it first, then the most used. */
  findTags(guildId: string, query: string, limit = 25): string[] {
    const q = query.toLowerCase().replace(/[%_\\]/g, (c) => `\\${c}`)
    const rows = this.db.prepare(`SELECT name FROM tags WHERE guild_id = ? AND name LIKE ? ESCAPE '\\'
      ORDER BY (name LIKE ? ESCAPE '\\') DESC, uses DESC, name LIMIT ?`).all(guildId, `%${q}%`, `${q}%`, limit)
    return rows.map((r) => String(r.name))
  }

  saveTag(guildId: string, name: string, content: string, authorId: string) {
    this.db.prepare(`INSERT INTO tags (guild_id, name, content, author_id, updated_at) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (guild_id, name) DO UPDATE SET content = excluded.content, author_id = excluded.author_id, updated_at = excluded.updated_at`)
      .run(guildId, name, content, authorId, Date.now())
  }

  /** Rename a tag, keeping its uses. False when the new name is taken. */
  renameTag(guildId: string, from: string, to: string): boolean {
    if (this.tag(guildId, to)) return false
    return this.db.prepare('UPDATE tags SET name = ? WHERE guild_id = ? AND name = ?').run(to, guildId, from).changes > 0
  }

  useTag(guildId: string, name: string) { this.db.prepare('UPDATE tags SET uses = uses + 1 WHERE guild_id = ? AND name = ?').run(guildId, name) }

  deleteTag(guildId: string, name: string): boolean {
    return this.db.prepare('DELETE FROM tags WHERE guild_id = ? AND name = ?').run(guildId, name).changes > 0
  }

  /** Every tag in a server, the most used first. */
  allTags(guildId: string): Tag[] {
    return this.db.prepare('SELECT name, content, author_id, updated_at, uses FROM tags WHERE guild_id = ? ORDER BY uses DESC, name').all(guildId).map((r) => plain<Tag>(r))
  }

  // --- reminders
  addReminder(userId: string, channelId: string, text: string, dueAt: number, guildId: string | null = null): number {
    return Number(this.db.prepare('INSERT INTO reminders (user_id, channel_id, guild_id, text, due_at, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(userId, channelId, guildId, text, dueAt, Date.now()).lastInsertRowid)
  }

  reminder(id: number): Reminder | undefined {
    const r = this.db.prepare('SELECT * FROM reminders WHERE id = ?').get(id)
    return r ? plain<Reminder>(r) : undefined
  }

  dueReminders(now = Date.now()): Reminder[] {
    return this.db.prepare('SELECT * FROM reminders WHERE due_at <= ? ORDER BY due_at LIMIT 50').all(now).map((r) => plain<Reminder>(r))
  }

  /** A server's waiting reminders, soonest first. */
  guildReminders(guildId: string): Reminder[] {
    return this.db.prepare('SELECT * FROM reminders WHERE guild_id = ? ORDER BY due_at LIMIT 500').all(guildId).map((r) => plain<Reminder>(r))
  }

  pendingReminders(userId: string): number {
    return Number(this.db.prepare('SELECT count(*) AS n FROM reminders WHERE user_id = ?').get(userId)?.n ?? 0)
  }

  /** Remove a reminder; with `userId`, only if it's theirs. */
  deleteReminder(id: number, userId?: string): boolean {
    const r = userId === undefined
      ? this.db.prepare('DELETE FROM reminders WHERE id = ?').run(id)
      : this.db.prepare('DELETE FROM reminders WHERE id = ? AND user_id = ?').run(id, userId)
    return r.changes > 0
  }

  // --- reports
  addReport(r: Pick<Report, 'guild_id' | 'channel_id' | 'message_id' | 'author_id' | 'reporter_id' | 'reason'> & { excerpt?: string }): number {
    return Number(this.db.prepare('INSERT INTO reports (guild_id, channel_id, message_id, author_id, reporter_id, reason, excerpt, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(r.guild_id, r.channel_id, r.message_id, r.author_id, r.reporter_id, r.reason, r.excerpt ?? null, Date.now()).lastInsertRowid)
  }

  report(id: number): Report | undefined {
    const r = this.db.prepare('SELECT * FROM reports WHERE id = ?').get(id)
    return r ? plain<Report>(r) : undefined
  }

  /** Where the report was posted in the mod log, so it can be updated from elsewhere (the dashboard). */
  setReportLog(id: number, channelId: string, messageId: string) {
    this.db.prepare('UPDATE reports SET log_channel_id = ?, log_message_id = ? WHERE id = ?').run(channelId, messageId, id)
  }

  /** A server's reports, newest first: open ones, handled ones, or all. */
  reports(guildId: string, status: 'open' | 'handled' | 'all' = 'all', limit = 200): Report[] {
    const where = status === 'open' ? 'AND handled_by IS NULL' : status === 'handled' ? 'AND handled_by IS NOT NULL' : ''
    return this.db.prepare(`SELECT * FROM reports WHERE guild_id = ? ${where} ORDER BY id DESC LIMIT ?`).all(guildId, limit).map((r) => plain<Report>(r))
  }

  openReports(guildId: string): number {
    return Number(this.db.prepare('SELECT count(*) AS n FROM reports WHERE guild_id = ? AND handled_by IS NULL').get(guildId)?.n ?? 0)
  }

  /** Mark a report handled. False when someone else got there first. */
  closeReport(id: number, by: string, outcome: string): boolean {
    return this.db.prepare('UPDATE reports SET handled_by = ?, outcome = ?, handled_at = ? WHERE id = ? AND handled_by IS NULL').run(by, outcome, Date.now(), id).changes > 0
  }

  /** Undo closeReport when the action itself failed. */
  reopenReport(id: number) { this.db.prepare('UPDATE reports SET handled_by = NULL, outcome = NULL, handled_at = NULL WHERE id = ?').run(id) }

  // --- activity
  logActivity(guildId: string, kind: string, a: { actor?: string | null; target?: string | null; detail?: string } = {}): Activity {
    const row: Omit<Activity, 'id'> = { guild_id: guildId, kind, actor_id: a.actor ?? null, target_id: a.target ?? null, detail: a.detail ?? '', created_at: Date.now() }
    const id = Number(this.db.prepare('INSERT INTO activity (guild_id, kind, actor_id, target_id, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(row.guild_id, row.kind, row.actor_id, row.target_id, row.detail, row.created_at).lastInsertRowid)
    const out = { id, ...row }
    this.events.emit('activity', out)
    return out
  }

  /** A server's activity, newest first; `kinds` narrows it, `before` (a time) pages back. */
  activity(guildId: string, opts: { kinds?: string[]; before?: number; limit?: number } = {}): Activity[] {
    const kinds = opts.kinds?.length ? `AND kind IN (${opts.kinds.map(() => '?').join(', ')})` : ''
    return this.db.prepare(`SELECT * FROM activity WHERE guild_id = ? AND created_at < ? ${kinds} ORDER BY created_at DESC, id DESC LIMIT ?`)
      .all(guildId, opts.before ?? Number.MAX_SAFE_INTEGER, ...(opts.kinds ?? []), Math.min(opts.limit ?? 50, 200)).map((r) => plain<Activity>(r))
  }

  /** How many of each kind, per UTC day, for the last `days` days (oldest first). */
  activityByDay(guildId: string, days: number, now = Date.now()): { day: string; counts: Record<string, number> }[] {
    const start = Math.floor(now / 86_400_000) - days + 1
    const rows = this.db.prepare('SELECT created_at / 86400000 AS d, kind, count(*) AS n FROM activity WHERE guild_id = ? AND created_at >= ? GROUP BY d, kind')
      .all(guildId, start * 86_400_000) as { d: number; kind: string; n: number }[]
    return Array.from({ length: days }, (_, k) => {
      const d = start + k
      const counts: Record<string, number> = {}
      for (const r of rows) if (Number(r.d) === d) counts[r.kind] = Number(r.n)
      return { day: new Date(d * 86_400_000).toISOString().slice(0, 10), counts }
    })
  }

  // --- role menus
  addRoleMenu(m: Omit<RoleMenu, 'id' | 'created_at'>): number {
    return Number(this.db.prepare('INSERT INTO role_menus (guild_id, channel_id, message_id, title, description, roles, kind, max_picks, emojis, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(m.guild_id, m.channel_id, m.message_id, m.title, m.description, JSON.stringify(m.roles), m.kind, m.max_picks, JSON.stringify(m.emojis), m.created_by, Date.now()).lastInsertRowid)
  }

  private menu(row: unknown): RoleMenu {
    const r = plain<Omit<RoleMenu, 'roles' | 'emojis'> & { roles: string; emojis: string }>(row)
    return { ...r, roles: JSON.parse(r.roles), emojis: JSON.parse(r.emojis), max_picks: Number(r.max_picks) }
  }

  /** The menu posted as this message, if any (reactions arrive with only the message). */
  roleMenuByMessage(messageId: string): RoleMenu | undefined {
    const r = this.db.prepare('SELECT * FROM role_menus WHERE message_id = ?').get(messageId)
    return r ? this.menu(r) : undefined
  }

  roleMenu(id: number): RoleMenu | undefined {
    const r = this.db.prepare('SELECT * FROM role_menus WHERE id = ?').get(id)
    return r ? this.menu(r) : undefined
  }

  roleMenus(guildId: string): RoleMenu[] {
    return this.db.prepare('SELECT * FROM role_menus WHERE guild_id = ? ORDER BY id DESC').all(guildId).map((r) => this.menu(r))
  }

  updateRoleMenu(id: number, m: Pick<RoleMenu, 'title' | 'description' | 'roles' | 'max_picks' | 'emojis'>) {
    this.db.prepare('UPDATE role_menus SET title = ?, description = ?, roles = ?, max_picks = ?, emojis = ? WHERE id = ?').run(m.title, m.description, JSON.stringify(m.roles), m.max_picks, JSON.stringify(m.emojis), id)
  }

  deleteRoleMenu(id: number) { this.db.prepare('DELETE FROM role_menus WHERE id = ?').run(id) }

  // --- dashboard sign-ins (the id is a hash of the cookie, so a copy of the database can't be used to sign in)
  saveSession(id: string, s: Session) {
    this.db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now())
    this.db.prepare('INSERT INTO sessions (id, user_id, user, token, expires_at) VALUES (?, ?, ?, ?, ?)').run(id, s.user_id, JSON.stringify(s.user), s.token, s.expires_at)
  }

  session(id: string): Session | undefined {
    const r = this.db.prepare('SELECT user_id, user, token, expires_at FROM sessions WHERE id = ? AND expires_at > ?').get(id, Date.now()) as { user_id: string; user: string; token: string; expires_at: number } | undefined
    return r ? { user_id: r.user_id, user: JSON.parse(r.user), token: r.token, expires_at: Number(r.expires_at) } : undefined
  }

  deleteSession(id: string) { this.db.prepare('DELETE FROM sessions WHERE id = ?').run(id) }
}
