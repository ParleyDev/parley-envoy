import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { Store } from '../src/store.ts'

const fresh = () => new Store(':memory:')

test('settings start empty and merge updates', () => {
  const s = fresh()
  assert.deepEqual(s.settings('g'), { log_channel: null, welcome_channel: null, welcome_message: null })
  s.updateSettings('g', { log_channel: 'logs' })
  s.updateSettings('g', { welcome_channel: 'hi' })
  assert.deepEqual(s.settings('g'), { log_channel: 'logs', welcome_channel: 'hi', welcome_message: null })
  s.updateSettings('g', { log_channel: null })
  assert.equal(s.settings('g').log_channel, null)
  assert.equal(s.settings('other').welcome_channel, null)
})

test('tags: save, find (prefix first, then most used), delete; per server', () => {
  const s = fresh()
  s.saveTag('g', 'rules', 'Be kind', 'u1')
  s.saveTag('g', 'server-rules', 'See #rules', 'u1')
  s.saveTag('g', 'faq', 'Read the FAQ', 'u1')
  s.saveTag('h', 'rules', 'Elsewhere', 'u2')
  s.useTag('g', 'server-rules')
  assert.deepEqual(s.findTags('g', 'ru'), ['rules', 'server-rules'])
  assert.deepEqual(s.findTags('g', ''), ['server-rules', 'faq', 'rules'])
  assert.deepEqual(s.findTags('g', '%'), [])
  s.saveTag('g', 'rules', 'Be very kind', 'u3')
  assert.equal(s.tag('g', 'rules')?.content, 'Be very kind')
  assert.equal(s.tag('h', 'rules')?.content, 'Elsewhere')
  assert.ok(s.deleteTag('g', 'rules'))
  assert.ok(!s.deleteTag('g', 'rules'))
})

test('reminders: due ones come out; only their owner can cancel', () => {
  const s = fresh()
  const past = s.addReminder('u1', 'c', 'stretch', Date.now() - 1000)
  const future = s.addReminder('u1', 'c', 'later', Date.now() + 60_000)
  assert.deepEqual(s.dueReminders().map((r) => r.id), [past])
  assert.equal(s.pendingReminders('u1'), 2)
  assert.ok(!s.deleteReminder(future, 'u2'))
  assert.ok(s.deleteReminder(future, 'u1'))
})

test('reports: the first moderator to act wins, and a failed action reopens it', () => {
  const s = fresh()
  const id = s.addReport({ guild_id: 'g', channel_id: 'c', message_id: 'm', author_id: 'a', reporter_id: 'r', reason: 'spam' })
  assert.ok(s.closeReport(id, 'mod1', 'Dismissed'))
  assert.ok(!s.closeReport(id, 'mod2', 'Message deleted'))
  assert.equal(s.report(id)?.handled_by, 'mod1')
  s.reopenReport(id)
  assert.ok(s.closeReport(id, 'mod2', 'Message deleted'))
})

test('activity: newest first, filtered by kind, counted by day', () => {
  const s = fresh()
  const seen: string[] = []
  s.events.on('activity', (a) => seen.push(a.kind))
  s.logActivity('g', 'join', { target: 'u1' })
  s.logActivity('g', 'warn', { actor: 'm', target: 'u1', detail: 'spam' })
  s.logActivity('h', 'join', { target: 'u2' })
  assert.deepEqual(seen, ['join', 'warn', 'join'])
  assert.deepEqual(s.activity('g').map((a) => a.kind), ['warn', 'join'])
  assert.deepEqual(s.activity('g', { kinds: ['join'] }).map((a) => a.target_id), ['u1'])
  const days = s.activityByDay('g', 3)
  assert.equal(days.length, 3)
  assert.deepEqual(days[2].counts, { join: 1, warn: 1 })
})

test('reports: listed by status; the log entry is remembered', () => {
  const s = fresh()
  const a = s.addReport({ guild_id: 'g', channel_id: 'c', message_id: 'm1', author_id: 'a', reporter_id: 'r', reason: 'spam', excerpt: 'buy now' })
  const b = s.addReport({ guild_id: 'g', channel_id: 'c', message_id: 'm2', author_id: 'a', reporter_id: 'r', reason: 'rude' })
  s.setReportLog(a, 'logs', 'entry')
  s.closeReport(b, 'mod', 'Dismissed')
  assert.deepEqual(s.reports('g', 'open').map((r) => r.id), [a])
  assert.deepEqual(s.reports('g', 'handled').map((r) => r.id), [b])
  assert.equal(s.openReports('g'), 1)
  assert.equal(s.report(a)?.log_message_id, 'entry')
  assert.equal(s.report(a)?.excerpt, 'buy now')
  assert.ok(s.report(b)?.handled_at)
})

test('tags: renaming keeps uses, and refuses a taken name', () => {
  const s = fresh()
  s.saveTag('g', 'rules', 'Be kind', 'u')
  s.saveTag('g', 'faq', 'Ask', 'u')
  s.useTag('g', 'rules')
  assert.ok(!s.renameTag('g', 'rules', 'faq'))
  assert.ok(s.renameTag('g', 'rules', 'house-rules'))
  assert.equal(s.tag('g', 'house-rules')?.uses, 1)
  assert.deepEqual(s.allTags('g').map((t) => t.name), ['house-rules', 'faq'])
})

test('role menus, reminders by server, and sessions', () => {
  const s = fresh()
  const id = s.addRoleMenu({ guild_id: 'g', channel_id: 'c', message_id: 'm', title: 'Pronouns', description: '', roles: ['r1', 'r2'], kind: 'select', max_picks: 0, emojis: [], created_by: 'u' })
  s.updateRoleMenu(id, { title: 'Pronouns!', description: 'pick', roles: ['r2'], max_picks: 0, emojis: [] })
  assert.deepEqual(s.roleMenus('g').map((m) => [m.title, m.roles]), [['Pronouns!', ['r2']]])
  const r = s.addRoleMenu({ guild_id: 'g', channel_id: 'c', message_id: 'm2', title: 'Colours', description: '', roles: ['r1', 'r2'], kind: 'reactions', max_picks: 1, emojis: ['🔴', '<:blue:00000000-0000-7000-8000-000000000001>'], created_by: 'u' })
  assert.deepEqual(s.roleMenuByMessage('m2'), { ...s.roleMenu(r)!, kind: 'reactions', max_picks: 1, emojis: ['🔴', '<:blue:00000000-0000-7000-8000-000000000001>'] })
  assert.equal(s.roleMenuByMessage('nope'), undefined)
  s.deleteRoleMenu(r)
  s.deleteRoleMenu(id)
  assert.equal(s.roleMenus('g').length, 0)
  s.addReminder('u', 'c', 'later', Date.now() + 1000, 'g')
  s.addReminder('u', 'dm', 'elsewhere', Date.now() + 1000, null)
  assert.deepEqual(s.guildReminders('g').map((r) => r.text), ['later'])
  s.saveSession('hash', { user_id: 'u', user: { id: 'u', username: 'u', display_name: 'U' }, token: 'oa_x', expires_at: Date.now() + 60_000 })
  assert.equal(s.session('hash')?.token, 'oa_x')
  s.saveSession('old', { user_id: 'u', user: { id: 'u', username: 'u', display_name: 'U' }, token: 'oa_y', expires_at: Date.now() - 1 })
  assert.equal(s.session('old'), undefined)
  s.deleteSession('hash')
  assert.equal(s.session('hash'), undefined)
})

test('an older database gets the new columns', () => {
  const dir = mkdtempSync(join(tmpdir(), 'envoy-test-'))
  const path = join(dir, 'old.db')
  const old = new DatabaseSync(path)
  old.exec('CREATE TABLE reminders (id INTEGER PRIMARY KEY, user_id TEXT NOT NULL, channel_id TEXT NOT NULL, text TEXT NOT NULL, due_at INTEGER NOT NULL)')
  old.exec("INSERT INTO reminders (user_id, channel_id, text, due_at) VALUES ('u', 'c', 'kept', 1)")
  old.close()
  const s = new Store(path)
  assert.deepEqual(s.dueReminders(2).map((r) => [r.text, r.guild_id]), [['kept', null]])
  s.close()
})

test('an older database gets the role menu style, limit and emojis, its menus staying select menus', async () => {
  const { DatabaseSync } = await import('node:sqlite')
  const { mkdtempSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const path = join(mkdtempSync(join(tmpdir(), 'envoy-old-')), 'old.db')
  const old = new DatabaseSync(path)
  old.exec(`CREATE TABLE role_menus (id INTEGER PRIMARY KEY, guild_id TEXT NOT NULL, channel_id TEXT NOT NULL, message_id TEXT NOT NULL UNIQUE, title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', roles TEXT NOT NULL, created_by TEXT NOT NULL, created_at INTEGER NOT NULL)`)
  old.prepare('INSERT INTO role_menus (guild_id, channel_id, message_id, title, roles, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run('g', 'c', 'm', 'Old', '["r1"]', 'u', 1)
  old.close()
  const s = new Store(path)
  const m = s.roleMenuByMessage('m')!
  assert.deepEqual([m.kind, m.max_picks, m.emojis, m.roles], ['select', 0, [], ['r1']])
  s.close()
})
