/**
 * Envoy's own data, in SQLite (Node's built-in `node:sqlite`): per-server settings, saved replies (tags), reminders and
 * reports. Warnings live in Parley itself, so moderators see them in Parley's own tools too.
 */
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
`

export interface Settings { log_channel: string | null; welcome_channel: string | null; welcome_message: string | null }
export interface Tag { name: string; content: string; author_id: string; updated_at: number; uses: number }
export interface Reminder { id: number; user_id: string; channel_id: string; text: string; due_at: number }
export interface Report { id: number; guild_id: string; channel_id: string; message_id: string; author_id: string; reporter_id: string; reason: string; created_at: number; handled_by: string | null; outcome: string | null }

export class Store {
  private readonly db: DatabaseSync

  constructor(path: string) {
    this.db = new DatabaseSync(path)
    this.db.exec('PRAGMA journal_mode = WAL')
    this.db.exec(SCHEMA)
  }

  close() { this.db.close() }

  // --- settings
  settings(guildId: string): Settings {
    const row = this.db.prepare('SELECT log_channel, welcome_channel, welcome_message FROM settings WHERE guild_id = ?').get(guildId)
    // Rows come back as null-prototype objects; copy into a plain one.
    return row ? { ...(row as unknown as Settings) } : { log_channel: null, welcome_channel: null, welcome_message: null }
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

  useTag(guildId: string, name: string) { this.db.prepare('UPDATE tags SET uses = uses + 1 WHERE guild_id = ? AND name = ?').run(guildId, name) }

  deleteTag(guildId: string, name: string): boolean {
    return this.db.prepare('DELETE FROM tags WHERE guild_id = ? AND name = ?').run(guildId, name).changes > 0
  }

  // --- reminders
  addReminder(userId: string, channelId: string, text: string, dueAt: number): number {
    return Number(this.db.prepare('INSERT INTO reminders (user_id, channel_id, text, due_at) VALUES (?, ?, ?, ?)').run(userId, channelId, text, dueAt).lastInsertRowid)
  }

  dueReminders(now = Date.now()): Reminder[] {
    return this.db.prepare('SELECT id, user_id, channel_id, text, due_at FROM reminders WHERE due_at <= ? ORDER BY due_at LIMIT 50').all(now) as unknown as Reminder[]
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
  addReport(r: Omit<Report, 'id' | 'created_at' | 'handled_by' | 'outcome'>): number {
    return Number(this.db.prepare('INSERT INTO reports (guild_id, channel_id, message_id, author_id, reporter_id, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(r.guild_id, r.channel_id, r.message_id, r.author_id, r.reporter_id, r.reason, Date.now()).lastInsertRowid)
  }

  report(id: number): Report | undefined {
    return this.db.prepare('SELECT * FROM reports WHERE id = ?').get(id) as unknown as Report | undefined
  }

  /** Mark a report handled. False when someone else got there first. */
  closeReport(id: number, by: string, outcome: string): boolean {
    return this.db.prepare('UPDATE reports SET handled_by = ?, outcome = ? WHERE id = ? AND handled_by IS NULL').run(by, outcome, id).changes > 0
  }

  /** Undo closeReport when the action itself failed. */
  reopenReport(id: number) { this.db.prepare('UPDATE reports SET handled_by = NULL, outcome = NULL WHERE id = ?').run(id) }
}
