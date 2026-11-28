import assert from 'node:assert/strict'
import { test } from 'node:test'
import { defaultDescription, emojiProblem } from '../src/features/roles.ts'

test('reaction emojis: unicode or a server emoji, as Parley accepts them', () => {
  for (const ok of ['🍌', '❤️', '👩‍💻', '🇫🇷', '<:potato:01a1f52b-f332-74f8-9dbd-3ad8b1d11735>', '<a:spin:01a1f52b-f332-74f8-9dbd-3ad8b1d11735>']) assert.equal(emojiProblem(ok), null, ok)
  // Keycaps carry a digit, which Parley refuses as a reaction.
  for (const bad of ['', 'a', '1️⃣', 'hi there', ':smile:', '<:x:1234>', '🍌🍌🍌🍌🍌🍌🍌🍌🍌']) assert.notEqual(emojiProblem(bad), null, bad)
})

test('the line under a menu says how it works', () => {
  assert.match(defaultDescription('select', 0), /as many as you like/)
  assert.match(defaultDescription('select', 1), /Pick one/)
  assert.match(defaultDescription('select', 3), /up to 3/)
  assert.match(defaultDescription('reactions', 1), /swaps/)
  assert.match(defaultDescription('reactions', 2), /up to 2/)
  assert.match(defaultDescription('reactions', 0), /Remove your reaction/)
})
