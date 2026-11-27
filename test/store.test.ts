import assert from 'node:assert/strict'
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
