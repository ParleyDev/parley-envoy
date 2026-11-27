import assert from 'node:assert/strict'
import { test } from 'node:test'
import { has, hasAny, Permissions, permissionName, RISKY } from '../src/parley/permissions.ts'
import { ApiError, refusal } from '../src/parley/rest.ts'
import { absoluteUrl, clip, fillTemplate, formatDuration, parseDuration, tagName } from '../src/util.ts'

test('parseDuration reads the usual ways of saying when', () => {
  assert.equal(parseDuration('10m'), 600_000)
  assert.equal(parseDuration('2h'), 7_200_000)
  assert.equal(parseDuration('1d 6h'), 108_000_000)
  assert.equal(parseDuration('1d6h'), 108_000_000)
  assert.equal(parseDuration('1 week'), 604_800_000)
  assert.equal(parseDuration('1 hour and 30 minutes'), 5_400_000)
  assert.equal(parseDuration('1.5h'), 5_400_000)
  assert.equal(parseDuration(' 90 MINS '), 5_400_000)
})

test("parseDuration refuses what it can't read", () => {
  for (const s of ['', 'soon', '10', '10 parsecs', 'h', '0m', '5m extra']) assert.equal(parseDuration(s), null, s)
})

test('formatDuration keeps the two largest parts', () => {
  assert.equal(formatDuration(60_000), '1 minute')
  assert.equal(formatDuration(5_400_000), '1 hour 30 minutes')
  assert.equal(formatDuration(108_000_000), '1 day 6 hours')
  assert.equal(formatDuration(694_861_000), '1 week 1 day')
  assert.equal(formatDuration(0), '0 seconds')
})

test('fillTemplate fills known placeholders and leaves others', () => {
  assert.equal(fillTemplate('Hi {user}, welcome to {Server}! {unknown}', { user: '<@1>', server: 'Cosy' }), 'Hi <@1>, welcome to Cosy! {unknown}')
})

test('tagName tidies names and refuses odd ones', () => {
  assert.equal(tagName(' Rules '), 'rules')
  assert.equal(tagName('how to join'), 'how-to-join')
  assert.equal(tagName('a'.repeat(33)), null)
  assert.equal(tagName('emoji 🎉'), null)
  assert.equal(tagName(''), null)
})

test('clip cuts long text with an ellipsis', () => {
  assert.equal(clip('short', 10), 'short')
  assert.equal(clip('a long sentence here', 10), 'a long se…')
})

test('permissions: Administrator has everything; hasAny for risky roles', () => {
  const mod = String(Permissions.KICK_MEMBERS | Permissions.MODERATE_MEMBERS)
  assert.ok(has(mod, Permissions.KICK_MEMBERS))
  assert.ok(!has(mod, Permissions.BAN_MEMBERS))
  assert.ok(has(String(Permissions.ADMINISTRATOR), Permissions.BAN_MEMBERS))
  assert.ok(!has(null, Permissions.KICK_MEMBERS))
  assert.ok(hasAny(String(Permissions.MANAGE_MESSAGES), RISKY))
  assert.ok(!hasAny(String(Permissions.SEND_MESSAGES | Permissions.VIEW_CHANNEL), RISKY))
  assert.equal(permissionName(Permissions.MODERATE_MEMBERS), 'Moderate members')
})

test('absoluteUrl puts Parley paths on Parley', () => {
  assert.equal(absoluteUrl('https://app.runparley.com', '/api/images/abc'), 'https://app.runparley.com/api/images/abc')
  assert.equal(absoluteUrl('http://localhost:18090', 'https://cdn.example.com/a.png'), 'https://cdn.example.com/a.png')
  assert.equal(absoluteUrl('https://app.runparley.com', null), null)
  assert.equal(absoluteUrl('https://app.runparley.com', ''), null)
})

test('refusal explains a 403 with Parley’s reason when it gave one', () => {
  assert.match(refusal(new ApiError(403, 'Forbidden'), 'Envoy'), /^Parley didn't let Envoy do that\. Its role may need/)
  assert.match(refusal(new ApiError(403, 'Accept the server rules before chatting.', 'rules_required'), 'Envoy'), /^Envoy hasn't accepted this server's rules/)
  assert.equal(refusal(new ApiError(403, 'Slow mode is on'), 'I'), "Parley didn't let me do that: Slow mode is on.")
})
